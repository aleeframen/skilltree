/** Fixed evaluation prompts. First eight are repeated across collection sizes.
 * The first accepted skill supplies the category check. */
export const trials = [
  ["Save Roblox player gems when they leave and load them on join", "Roblox", "roblox-datastores"],
  ["Diagnose a slow React component that renders too often", "React", "react-component-performance", "react-best-practices"],
  ["Speed up a PostgreSQL query by choosing better indexes", "PostgreSQL", "postgresql-optimization", "postgres-best-practices", "supabase-postgres-best-practices", "sql-optimization-patterns"],
  ["Create pytest fixtures and mocks for a Python package", "Testing", "python-testing-patterns"],
  ["Run a multi-container app with Docker Compose", "Containers", "docker-compose", "docker-expert"],
  ["Analyze failing GitHub Actions logs and propose a fix", "DevOps", "github-actions-debugger", "github-actions"],
  ["Use Playwright to check the login flow in a browser", "Testing", "playwright-skill"],
  ["Explain generic conditional types in TypeScript", "TypeScript", "typescript-advanced-types", "typescript-expert", "typescript-pro"],
  ["Explore several approaches to my vague feature idea before writing code", "Planning", "brainstorming", "multi-agent-brainstorming"],
  ["Coordinate several agents to implement a feature from a PRD", "Multi-Agent", "loki-mode"],
  ["Should a Roblox module run from a Script or a LocalScript in Luau?", "Roblox", "roblox-luau"],
  ["Validate RemoteEvent arguments on the Roblox server", "Roblox", "roblox-networking"],
  ["Scale a ScreenGui in Roblox for mobile screens using UDim2", "Roblox", "roblox-ui"],
  ["Plan production deployment on Kubernetes with Helm charts", "Deployment", "kubernetes-deployment", "kubernetes-architect", "kubernetes-ops"],
  ["Create a Terraform module for AWS infrastructure", "DevOps", "terraform-aws", "terraform-aws-modules", "terraform-module-library", "terraform-infrastructure"],
  ["Build an async FastAPI endpoint using Pydantic", "Backend", "fastapi-pro", "python-fastapi-development", "fastapi-router-py", "fastapi-templates"],
  ["Adopt Redux Toolkit or Zustand for shared React state", "React", "react-state-management", "react-patterns"],
  ["Convert React class components to hooks during a version upgrade", "React", "react-modernization"],
  ["Define design tokens and button variants in Tailwind CSS", "Frontend", "tailwind-design-system", "tailwind-patterns"],
  ["Fix keyboard navigation and missing ARIA labels in our HTML", "Frontend", "fixing-accessibility", "better-accessibility", "accessibility-compliance-accessibility-audit"],
  ["Plan Prisma schema migrations for a relational database", "Databases", "prisma-expert"],
  ["Set up a build and test workflow using GitHub Actions", "DevOps", "github-actions-templates", "github-actions", "github-actions-advanced"],
  ["Generate API documentation from endpoint code", "Backend", "api-documentation-generator", "api-documentation", "api-documenter"],
  ["Write a conventional commit message for the staged diff", "Git", "git-commit-message"],
  ["Explain Java 21 virtual threads with an example", "Java", "java-pro", "modern-java-guidance"],
  ["Build a Flutter widget with Dart", "Mobile", "flutter-expert"]
];

export const controls = [
  "Thanks for your help", "Hello there", "Okay, understood", "What is 2 + 3?",
  "What day comes after Tuesday?", "Say hi", "Please wait a moment",
  "What color is the sky?", "Repeat the word orange", "How many letters are in cat?"
];
