# SkillTree guide

## Guided setup

Run `node skilltree.mjs discover` to preview project and user folders under .agents/skills, .claude/skills and .codex/skills. Discovery skips symlinked roots, hidden-only folders and folders containing only the router. Run `node skilltree.mjs setup` for guided setup. The wizard lists detected roots before indexing. Choose numbers such as `1,3`, type `all`, or enter a directory. Existing projects retain their sources. Supply explicit paths to add more.

```sh
node skilltree.mjs setup "/path/to/team" "/path/to/personal" --client both
node skilltree.mjs setup "/path/to/reviewed-library" --yes --client codex
```

With `--yes`, a new index uses all detected roots unless you supply paths. The default adapter choice is none. Choose `--global` to set up your user profile. Only use folders you trust. For project setup the adapter runs from the project root. The wizard stores the runtime under .skilltree/runtime-0.6.1 when installing adapters. Keep that directory local. Use `node .skilltree/runtime-0.6.1/skilltree.mjs restore both` from that project to remove unchanged adapters. For global setup run the CLI with `--global restore both`.

The wizard leaves native discovery enabled. The historical token reduction requires [isolated discovery](../bench/TOKENS.md). If an older adapter points to a different checkout, restore it from the original checkout before switching. Modified adapters are preserved.

## Multiple libraries

On upgrade, run `node skilltree.mjs scan` once to populate the new metadata. The first uncached full refresh also does this automatically. No reinstallation is needed.

- Use `scan DIR` for one registered root after adding, editing or removing skills there. Only that tree is traversed. Counts of changes refer to the selected tree and total covers the whole index. A partial scan expires the global snapshot. Use `--cached` for the next search to avoid a full refresh if the other libraries are unchanged. Use a full scan after changing classification rules.
- Use `list --root DIR` or `search --root DIR "task"` to select a registered library. Nested sources use the most specific registered root.
- The index reads scalar `author`, `source` and `license` fields from front matter or its metadata block. These are author-supplied claims. Set defaults for a folder by adding a `sources` object to .skilltree/config.json keyed by the absolute root returned by `doctor`. For example, `{"sources":{"/work/team":{"collection":"Team","author":"Design group","source":"Internal"}}}`. Explicit skill fields take priority. Use `list` or `search --json` to see the metadata.
- `duplicates` reports matching names and SHA-256 hashes of nonempty instruction bodies after normalizing line endings and trimming outer whitespace. Search keeps the highest-ranked eligible copy. Supporting files, front matter and licenses may differ. Use `--keep-duplicates` to see alternatives. No skill is modified.

### Compatibility

Use `node skilltree.mjs check deploy-helper schema-review` to inspect a proposed set by exact name. Optional SkillTree declarations in SKILL.md front matter accept comma-separated names or one-line lists.

```yaml
requires-skills: [schema-review]
conflicts-with: production-lock
```

The report lists unknown or ambiguous names, missing requirements, declared conflicts and repeated instruction bodies. An empty issues array means no declared issue was found. It cannot detect arbitrary conflicts in prose, check permissions or validate supporting scripts.

### Response budgets

Run `node skilltree.mjs search --budget 180 --vocab /path/to/o200k_base.tiktoken "review SQL migrations"` for a JSON shortlist. See [vocabulary setup](evaluation.md). CLI vocabulary paths resolve from the shell directory. To budget the installed adapters too, add `budget` and optionally `vocab` to .skilltree/config.json. Relative config paths resolve from the project root.

Budgeting keeps a ranked prefix of complete name and path pairs, then adds groups and descriptions if space permits. Compact mode omits extras. If the first result does not fit, the output is `[]`. An impossible budget fails. The limit includes the final newline and excludes the command, adapter, model framing and subsequent skill reads. Without a vocabulary the limit is in UTF-8 bytes, a conservative upper bound for o200k_base. Loading an exact vocabulary adds startup work. No budget is imposed by default.

## Try it

Run from the extracted repository in a terminal with Node.js 24 or newer. The project defaults to the current directory. On Windows, use PowerShell.

```sh
node --version
node --test
node skilltree.mjs init
node skilltree.mjs groups
node skilltree.mjs search "save Roblox player data with DataStore"
node skilltree.mjs explain "brainstorming"
node skilltree.mjs doctor
```

With no arguments, `init` registers existing user and project skill directories under `.agents/skills` and `.claude/skills`. If you prefer a specific library, run `init "/path/to/library"` instead. Run init only once per project. A skill directory contains SKILL.md with a name and description in YAML frontmatter. The directory name can supply a missing name.

### Add one or many

```sh
node skilltree.mjs add "/path/to/my-skill"
node skilltree.mjs add "/path/to/collection" "/path/to/second-collection"
node skilltree.mjs scan
node skilltree.mjs list --group Roblox
node skilltree.mjs review
node skilltree.mjs duplicates
```

Add registers directories in place. Search and explain reuse a persistent SQLite snapshot for up to 30 seconds across processes. Set `cacheMs` to 0 for immediate discovery, or use `--fresh` for one search. List and scan normally refresh immediately. Use `--cached` to skip traversal. Search rechecks shortlisted files for removal and manual-only flags even on cache hits. Metadata can be stale until refresh. There is no background watcher.

A directory containing SKILL.md is a leaf. Its internal examples are skipped. For a nested collection with its own top-level SKILL.md, register the inner skill directory separately. To unregister a source, remove it from the roots array in .skilltree/config.json and run scan. A missing configured root aborts the update to preserve the previous index.

## Use in a project

Run these commands from this repository. Replace the example project path with an existing, trusted directory. If you initialized the current directory above, omit the second init and use `node skilltree.mjs install both`.

```sh
node skilltree.mjs --project "/path/to/app" init "/path/to/collection"
node skilltree.mjs --project "/path/to/app" install both
node skilltree.mjs --project "/path/to/app" doctor
```

| Host | Generated project file | Try in a fresh local session |
| --- | --- | --- |
| Codex CLI | .agents/skills/skilltree-router/SKILL.md | `$skilltree-router choose a skill for this React bug` |
| Claude Code | .claude/skills/skilltree-router/SKILL.md | `/skilltree-router choose a skill for this React bug` |

You can install either client alone with `install codex` or `install claude`. The adapter asks the model to summarize the task, invoke local search from the project root, inspect the result and read the chosen skill. It requires access to Node, the router checkout, and the selected source. The adapter only runs when invoked. The host controls implicit invocation. The adapter cannot reproduce another host's tools, hooks or permissions.

**Keep the checkout in place.** Generated files reference the absolute local script path. Exclude both generated skilltree-router directories from Git in the target project. State is stored under a self-ignored .skilltree directory, including local paths and descriptions. Do not commit the database, configs or generated adapters. Only use trusted projects and skill sources. Search reads metadata and does not execute skill scripts. A selected skill can still propose unsafe actions, so review it before use.

```sh
node skilltree.mjs --project "/path/to/app" restore both
```

Restore removes only adapters that still match the template. Run it before moving or updating the checkout. Modified files are preserved and require manual review. To reset the index, remove only the project's generated .skilltree directory after backing up your preferences. No global settings are changed.

**Context use.** Existing native skills remain visible to their hosts. For a router-only experiment, use an isolated profile with a separate collection outside both native discovery paths and only the adapter installed. Indexing an existing global collection alone does not reduce its native context overhead.

## Install across local projects

Run these commands once from the checkout. The global profile uses the user's home directory for its separate .skilltree index and both native skill directories. Use only one installation scope per project to avoid duplicate adapters. Global searches use the current working directory for technology detection.

```sh
node skilltree.mjs --global init
node skilltree.mjs --global install both
node skilltree.mjs --global doctor
node skilltree.mjs --global search --compact "roblox datastore"
```

Remove the adapters with `node skilltree.mjs --global restore both`. This leaves the index intact. Rerunning project install updates an unmodified v0.1 adapter in place. Modified adapters are protected.

## Customize classification

Edit .skilltree/config.json, preserving the generated roots. For example, merge these fields into the existing object.

```json
{
  "categories": { "Game economy": ["game economy", "tycoon", "rebirth"] },
  "overrides": { "loki-mode": ["Multi-Agent", "Orchestration"] },
  "aliases": { "brainstorming": ["idea workshop", "whiteboard"] },
  "strict": false
}
```

- Labels overlap. A skill can belong to both Python and Testing. Keywords match whole words and phrases in the name and description. If neither matches, the classifier checks the first 750 body characters. The review command lists Uncategorized skills. Review labels before relying on them.
- A custom category replaces the same built-in label's keyword list. An override replaces the full classification. An absolute SKILL.md path beats a name override. Duplicates reports shared names and matching instruction bodies without merging or deleting skills.
- Exact normalized names take priority. Keyword mode uses BM25-style scoring with title boosts. Semantic mode expands a local synonym dictionary. Hybrid weights aliases less than literal terms and uses project markers such as package.json and default.project.json.
- The CLI defaults to adaptive mode. It prioritizes matching taxonomy groups, backs off to global candidates and filters weak matches using coverage, title evidence and concept families. Scores are not probabilities. The default `minConfidence` is 0.55 on a 0–1 scale. Set `"mode":"hybrid"` in config for wider recall. Use `explain` for evidence or `search --compact` to return only names and paths.
- `--mode vector` uses 384-dimensional offline random indexing learned from the catalog. Optionally set `vectorFile` to an absolute local UTF-8 word2vec or GloVe text file up to 32 MiB. The default `vectorThreshold` is 0.25. This experimental mode rebuilds in memory per process and is best for repeated searches via buildVectorRouter. It does not combine with strict mode and currently over-suggests skills.
- Use `search --strict` to require stronger evidence, or set strict to true for the whole project. This can miss valid tasks. Use `--limit 5`, `--mode keyword`, `--group Python` or `--json` for other options. Use `--` before a query beginning with a dash.
- The reader supports common scalar frontmatter, not all YAML. It skips explicit manual-only flags it recognizes, linked descendants, oversized files and the router itself. It cannot enforce every host policy. Check scan warnings. Files are limited to 1 MiB and indexed descriptions to 4,096 characters.
