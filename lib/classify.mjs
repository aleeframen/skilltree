// Flat labels permit overlapping domains without requiring a single parent.
export const categories = {
  'Game Development': ['game development', 'game design', 'gameplay', 'unity', 'godot', 'unreal', 'roblox', 'luau', 'gamedev'],
  Roblox: ['roblox', 'luau', 'rojo'],
  Frontend: ['react', 'nextjs', 'next.js', 'frontend', 'front end', 'vue', 'angular', 'svelte', 'css', 'html', 'tailwind', 'web design'],
  React: ['react', 'reactjs', 'nextjs', 'next.js', 'jsx', 'tsx'],
  Backend: ['backend', 'back end', 'api', 'apis', 'restful', 'graphql', 'fastapi', 'django', 'express', 'microservices', 'postgres', 'postgresql', 'mysql'],
  Databases: ['database', 'databases', 'sql', 'sqlite', 'postgresql', 'postgres', 'mysql', 'mongodb', 'redis', 'prisma', 'supabase', 'nosql'],
  PostgreSQL: ['postgres', 'postgresql', 'psql'],
  Planning: ['brainstorming', 'brainstorm', 'ideation', 'planning', 'roadmap', 'implementation plan', 'writing plans', 'requirements gathering'],
  'Multi-Agent': ['multiagent', 'multi agent', 'loki mode', 'subagent', 'subagents', 'swarm', 'agent orchestration', 'parallel agents'],
  Orchestration: ['orchestration', 'multi agent', 'loki mode', 'multiagent', 'workflow automation'],
  Python: ['python', 'python3', 'pytest', 'django', 'fastapi', 'pandas', 'numpy', 'pydantic', 'flask'],
  Java: ['java', 'jvm', 'spring boot', 'maven'],
  JavaScript: ['javascript', 'nodejs', 'node.js', 'npm', 'jsx', 'js'],
  TypeScript: ['typescript', 'tsx', 'tsconfig'],
  Rust: ['rust', 'cargo', 'rustlang'],
  Go: ['golang', 'go language', 'go programming'],
  Mobile: ['android', 'ios', 'flutter', 'react native', 'swiftui', 'mobile app'],
  Testing: ['test', 'testing', 'tests', 'pytest', 'tdd', 'jest', 'vitest', 'playwright', 'cypress', 'selenium', 'quality assurance', 'e2e'],
  Debugging: ['debug', 'debugging', 'troubleshoot', 'troubleshooting', 'root cause', 'bug fix'],
  'Code Review': ['code review', 'review code', 'reviewer', 'pull request review', 'pr review'],
  Containers: ['docker', 'dockerfile', 'container', 'containers', 'kubernetes', 'k8s', 'podman', 'containerization'],
  Deployment: ['deployment', 'deploy', 'deploying', 'deployments', 'ci cd', 'continuous delivery'],
  DevOps: ['devops', 'docker', 'dockerfile', 'kubernetes', 'k8s', 'helm', 'terraform', 'ci cd', 'github actions', 'deployment', 'deploy', 'ansible', 'infrastructure'],
  Cloud: ['cloud', 'aws', 'azure', 'gcp', 'lambda', 'serverless', 'google cloud'],
  Security: ['security', 'secure coding', 'vulnerability', 'vulnerabilities', 'owasp', 'authentication', 'oauth', 'authorization', 'compliance'],
  'AI & ML': ['ai', 'ml', 'llm', 'llms', 'neural network', 'machine learning', 'deep learning', 'rag', 'embeddings', 'pytorch', 'tensorflow', 'openai', 'langchain'],
  Data: ['data analysis', 'data science', 'analytics', 'data engineering', 'pandas', 'statistics', 'statistical', 'data visualization', 'etl', 'dashboard'],
  Research: ['research', 'literature review', 'academic', 'scholarly', 'citations', 'papers'],
  Design: ['design system', 'ui', 'ux', 'wireframe', 'figma', 'visual design', 'graphic design', 'typography', 'web design', 'branding'],
  Media: ['video', 'image generation', 'photography', '3d', 'animation', 'audio', 'music', 'blender', 'remotion'],
  Documents: ['document', 'documents', 'docx', 'pdf', 'xlsx', 'spreadsheet', 'excel', 'pptx', 'presentation', 'slides'],
  Writing: ['writing', 'editing', 'blog', 'copywriting', 'documentation', 'proofreading', 'readme'],
  Marketing: ['marketing', 'seo', 'advertising', 'campaign', 'social media', 'copywriting'],
  Business: ['business', 'management', 'crm', 'sales', 'enterprise', 'startup', 'odoo'],
  Finance: ['finance', 'financial', 'accounting', 'investment', 'trading', 'budgeting'],
  Automation: ['automation', 'automate', 'automating', 'zapier', 'n8n', 'scripting'],
  Git: ['git', 'github', 'gitlab', 'pull request', 'merge conflict'],
};

export function normalize(text = '') {
  return String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();
}

function compile(rules) {
  return Object.entries(rules).map(([group, words]) => {
    if (!Array.isArray(words) || words.some(w => typeof w !== 'string' || !normalize(w)))
      throw new TypeError('Expected nonempty keywords for group ' + group);
    return [group, words.map(w => ' ' + normalize(w) + ' ')];
  });
}
const defaults = compile(categories);

export function classify({name, description = '', path, body = ''}, config = {}) {
  const overrides = config.overrides ?? {};
  const key = path && Object.hasOwn(overrides, path) ? path : name;
  if (Object.hasOwn(overrides, key)) {
    const groups = overrides[key];
    if (!Array.isArray(groups) || !groups.length || groups.some(g => typeof g !== 'string' || !g.trim()))
      throw new TypeError('Expected override labels for ' + key);
    return [...new Set(groups)];
  }
  const custom = compile(config.categories ?? {});
  const rules = custom.length ? [...custom, ...defaults.filter(([k]) => !Object.hasOwn(config.categories, k))] : defaults;
  const find = text => {
    const value = ' ' + normalize(text) + ' ';
    return rules.filter(([, terms]) => terms.some(term => value.includes(term))).map(([group]) => group);
  };
  const primary = find(name);
  const labels = [...new Set([...primary, ...find(description)])];
  if (labels.length) return labels;
  // Body-only matches are a fallback: long examples often mention unrelated tools.
  const fallback = find(body.slice(0, 750));
  return fallback.length ? fallback : ['Uncategorized'];
}
