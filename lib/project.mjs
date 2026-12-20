import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function projectGroups(project) {
  const groups = new Set();
  const markers = {
    'pyproject.toml':['Python'], 'requirements.txt':['Python'],
    'default.project.json':['Roblox','Game Development'], 'pom.xml':['Java'],
    'Cargo.toml':['Rust'], 'go.mod':['Go'], 'package.json':['JavaScript'],
    'tsconfig.json':['TypeScript'], 'Dockerfile':['Containers']
  };
  for (const [file, labels] of Object.entries(markers)) {
    if (existsSync(join(project,file))) labels.forEach(label => groups.add(label));
  }
  try {
    const pkg = JSON.parse(readFileSync(join(project,'package.json'),'utf8'));
    if (pkg.dependencies?.react || pkg.devDependencies?.react) groups.add('React');
  } catch { /* A missing or incomplete project manifest is optional. */ }
  return [...groups];
}
