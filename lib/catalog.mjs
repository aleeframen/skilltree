import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { classify } from './classify.mjs';

function schema(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS skills (
    path TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
    groups_json TEXT NOT NULL, stamp TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS catalog_snapshot (
    id INTEGER PRIMARY KEY CHECK (id=1), signature TEXT NOT NULL,
    finished INTEGER NOT NULL, report TEXT NOT NULL
  )`);
  if (!db.prepare('PRAGMA table_info(skills)').all().some(c=>c.name==='details'))
    db.exec("ALTER TABLE skills ADD COLUMN details TEXT NOT NULL DEFAULT '{}'");
}

// Read only the scalar subset of frontmatter used for routing. Never resolve
// tags/anchors, open referenced files, import code, or execute skill scripts.
function field(header, key) {
  const match = header.match(new RegExp('^' + key + ':[ \\t]*([^\\n]*(?:\\n[ \\t]+[^\\n]*)*)', 'm'));
  if (!match) return '';
  let value = match[1].trim().replace(/^[|>][+-]? *(?:#[^\n]*)?\n/, '').replace(/\s+/g, ' ');
  if (value.startsWith('"')) {
    value = value.replace(/"\s+#.*$/, '"');
    try { value = JSON.parse(value); } catch { value = value.replace(/^"|"$/g, ''); }
  } else if (value.startsWith("'")) {
    value = value.replace(/'\s+#.*$/, "'").replace(/^'|'$/g, '').replaceAll("''", "'");
  } else value = value.replace(/\s+#.*$/, '');
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
}

function parse(path, report) {
  const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = text.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!header) {
    report.warnings.push(`Missing or malformed frontmatter: ${path}`);
    return;
  }
  const name = field(header[1], 'name') || basename(dirname(path));
  if (name === 'skilltree-router' || /^true$/i.test(field(header[1], 'disable-model-invocation'))) {
    report.excluded++;
    return;
  }
  const description = field(header[1], 'description');
  if (!description || name.length > 256 || /[\\/\x00-\x1f]/.test(name)) {
    report.warnings.push(`Invalid skill name or missing description: ${path}`);
    return;
  }
  const meta=header[1].match(/^metadata:[ \t]*\n((?:[ \t]+[^\n]*(?:\n|$))+)/m)?.[1] ?? '';
  const get=k=>field(header[1],k)||field(meta.replace(/^[ \t]+/gm,''),k);
  const names=k=>get(k).replace(/^\[|\]$/g,'').split(',').map(x=>x.trim().replace(/^["']|["']$/g,'')).filter(Boolean);
  return { name, description: description.slice(0, 4096), path, body: text.slice(header[0].length),
    author:get('author'),source:get('source'),license:get('license'),requires:names('requires-skills'),conflicts:names('conflicts-with') };
}

// Each SKILL.md marks a leaf. Avoid indexing nested examples or wandering
// through symlinks, dependency trees and version control data.
function* discover(roots, warnings) {
  const pending = roots.map(path => realpathSync.native(path));
  const visited = new Set();
  while (pending.length) {
    const dir = pending.pop();
    if (visited.has(dir)) continue;
    visited.add(dir);
    const entries = readdirSync(dir, { withFileTypes: true });
    const skill = entries.find(e => e.name === 'SKILL.md');
    if (skill) {
      if (skill.isFile()) yield join(dir, skill.name);
      else warnings.push(`Skipping non-regular SKILL.md in ${dir}`);
      continue;
    }
    for (const entry of entries) {
      if (entry.isDirectory() && !['.git', 'node_modules', '.venv'].includes(entry.name))
        pending.push(join(dir, entry.name));
    }
  }
}

function stat(path) {
  return lstatSync(path, { bigint: true, throwIfNoEntry: false });
}

function fingerprint(info) {
  return info ? `${info.ctimeNs}:${info.mtimeNs}:${info.size}` : '-';
}

function inspect(path) {
  const info = stat(path);
  const agents = join(dirname(path), 'agents');
  const policyPath = join(agents, 'openai.yaml');
  const agentDir = stat(agents);
  const policy = agentDir?.isDirectory() ? stat(policyPath) : undefined;
  if (!info?.isFile() || info.size > 1048576n || agentDir?.isSymbolicLink()
      || (policy && (!policy.isFile() || policy.size > 1048576n))) return;
  return { info, policy, policyPath };
}

function manualOnly({ policy, policyPath }) {
  return policy && /(?:^|[{,])[ \t]*['"]?allow_implicit_invocation['"]?\s*:\s*['"]?false\b/im
    .test(readFileSync(policyPath, 'utf8').replace(/^\uFEFF/, ''));
}

// Shortlists may be stale. Recheck the actual file, ancestors and policy
// before returning a recommendation, even within the snapshot lifetime.
export function eligible(path) {
  try {
    if (basename(path) !== 'SKILL.md' || realpathSync.native(path) !== resolve(path)) return false;
    const files = inspect(path);
    return Boolean(files && !manualOnly(files) && parse(path, { excluded: 0, warnings: [] }));
  } catch {
    return false;
  }
}

function signature(roots, config) {
  return createHash('sha256').update('catalog-v2:' + JSON.stringify(
    [roots.map(root => resolve(root)), config])).digest('hex');
}

export function fastScan(db, roots, config = {}, ttlMs = 30000) {
  schema(db);
  const snapshot = db.prepare('SELECT * FROM catalog_snapshot WHERE id=1').get();
  if (snapshot && snapshot.signature === signature(roots, config)) {
    const age = Date.now() - snapshot.finished;
    if (Number.isFinite(ttlMs) && age >= 0 && age < ttlMs) {
      const report = JSON.parse(snapshot.report);
      return { ...report, cached: true, added: 0, updated: 0, removed: 0, unchanged: report.total };
    }
  }
  return { ...scan(db, roots, config), cached: false };
}

// roots is the full set for the snapshot. A failed traversal rolls the entire
// update back instead of turning an unreadable directory into mass removals.
export function scan(db, roots, config = {}, onlyRoot) {
  if (!Array.isArray(roots)) throw new TypeError('Expected an array of skill directories');
  schema(db);
  const report = { added: 0, updated: 0, unchanged: 0, removed: 0, total: 0, duplicates: 0, excluded: 0, warnings: [] };
  // Registering another source or changing ranking options must not reparse
  // every existing skill. Only classification rules affect stored metadata.
  const scope=onlyRoot && realpathSync.native(onlyRoot);
  if(scope && !roots.some(root=>resolve(root)===scope)) throw Error('Select a configured root for a partial scan');
  const version = createHash('sha256').update('3:' + JSON.stringify(
    [config.categories, config.overrides, config.revision])).digest('hex');
  const put = db.prepare('INSERT OR REPLACE INTO skills (path,name,description,groups_json,stamp,details) VALUES (?,?,?,?,?,?)');
  const remove = db.prepare('DELETE FROM skills WHERE path=?');
  db.exec('SAVEPOINT catalog_scan');
  try {
    const prefix=scope && join(scope,sep);
    // Bound the indexed range at the next character after the path separator.
    const end=scope && prefix.slice(0,-1)+String.fromCharCode(sep.charCodeAt(0)+1);
    const old = new Map((scope ? db.prepare('SELECT path,stamp FROM skills WHERE path>=? AND path<?').all(prefix,end)
      : db.prepare('SELECT path,stamp FROM skills').all()).map(r => [r.path, r.stamp]));
    for (const path of discover(scope?[scope]:roots, report.warnings)) {
      const files = inspect(path);
      if (!files) {
        report.warnings.push(`Skipped unsafe or oversized skill or policy: ${path}`);
        continue;
      }
      const stamp = [version, fingerprint(files.info), fingerprint(files.policy)].join(':');
      if (old.get(path) === stamp) {
        report.unchanged++;
      } else {
        if (manualOnly(files)) {
          report.excluded++;
          continue;
        }
        const skill = parse(path, report);
        if (!skill) continue;
        const groups = classify(skill, config);
        const {author,source,license,requires,conflicts}=skill;
        const body=skill.body.trim();
        const digest=body ? createHash('sha256').update(body).digest('hex') : null;
        put.run(path, skill.name, skill.description, JSON.stringify(groups), stamp,
          JSON.stringify({author,source,license,requires,conflicts,digest}));
        if (old.has(path)) report.updated++;
        else report.added++;
      }
      old.delete(path);
    }
    for (const path of old.keys()) remove.run(path);
    report.removed = old.size;
    report.total = db.prepare('SELECT COUNT(*) n FROM skills').get().n;
    report.duplicates = report.total - db.prepare('SELECT COUNT(DISTINCT name COLLATE NOCASE) n FROM skills').get().n;
    if(scope){
      report.root=scope;
      db.exec('DELETE FROM catalog_snapshot');
    }else db.prepare('INSERT OR REPLACE INTO catalog_snapshot (id,signature,finished,report) VALUES (1,?,?,?)')
      .run(signature(roots, config), Date.now(), JSON.stringify(report));
    db.exec('RELEASE catalog_scan');
    return report;
  } catch (err) {
    db.exec('ROLLBACK TO catalog_scan; RELEASE catalog_scan');
    throw err;
  }
}

export function list(db) {
  schema(db);
  return db.prepare('SELECT path,name,description,groups_json,details FROM skills ORDER BY name,path')
    .all().map(({path, name, description, groups_json,details}) => ({path, name, description, groups: JSON.parse(groups_json),...JSON.parse(details)}));
}
