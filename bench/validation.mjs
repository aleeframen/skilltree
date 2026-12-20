// Independent validation panel. Keep separate from the development cases.
// Each task gives an expected group and one or more acceptable skill names.
export const validation = [
  ["My Roblox racing game needs cars to pass through each other but still collide with walls. How should I configure the parts?", "Roblox", "roblox-physics"],
  ["Balance the cost of each upgrade against passive earnings and rebirth timing in my Roblox tycoon.", "Game Development", "roblox-simulator-economy"],
  ["Deploy a serverless AWS Lambda handler that runs when an object lands in a bucket.", "Cloud", "aws-lambda"],
  ["Draw our sign-in exchange as a Mermaid sequence diagram in the architecture guide.", "Design", "mermaid-expert", "diagram-generator"],
  ["I need a second checkout of this Git repository so I can fix a production bug without stashing my current work.", "Git", "using-git-worktrees", "git-advanced-workflows"],
  ["My Rust importer mistakes a newline inside a quoted CSV field for the start of a new row.", "Rust", "rust-csv-logical-records"],
  ["Search engines stopped indexing our product pages. Audit what is hurting organic traffic.", "Marketing", "seo-audit", "on-page-seo-audit-checker"],
  ["Set up Redis Sentinel and persistence for the cache cluster.", "Databases", "redis"],
  ["Generate typed GraphQL mutations for our Apollo Client app.", "Backend", "graphql-schema", "graphql", "graphql-architect"],
  ["Design a landing page that turns visitors into trial signups, with social proof above the pricing section.", "Design", "landing-page-design", "landing-page", "landing-page-generator"],
  ["Automatically compile merged pull requests and commits into a changelog for every release.", "Automation", "changelog-automation", "changelog-updates"],
  ["Where should server components live when switching a Next.js project to the App Router?", "Frontend", "nextjs-app-router-patterns", "nextjs-best-practices", "react-nextjs-development"],
  ["A previously passing test fails intermittently. Help isolate the root cause before suggesting any changes.", "Debugging", "systematic-debugging", "debugging-strategies", "code-showcase-systematic-debugging"],
  ["Our Python sqlite3 script leaves partial writes after an error. Investigate why rollback misses some statements.", "Python", "python-sqlite-transaction-control", "sqlite-development"],
  ["Write a README for this small repository that covers setup and the first working example.", "Documents", "readme", "documentation", "documentation-templates"]
];

export const negatives = [
  "Good morning!",
  "How many months are there in a year?",
  "Which is heavier, a pound of feathers or a pound of bricks?",
  "How many minutes are in two and a half hours?",
  "Is a tomato botanically a fruit?",
  "What is the capital of France?",
  "Name the four seasons.",
  "What comes next in the sequence 2, 4, 6, 8?",
  "What is the opposite of narrow?",
  "Can you hear me?",
  "Hold on while I find my notes.",
  "That answers my question, thank you."
];
