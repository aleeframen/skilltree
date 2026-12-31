# Release notes

## 0.7.0

- Portable T3 Code, OpenCode, Gemini CLI and shared Agent Skills project adapters alongside Codex and Claude Code.
- Lightweight, default-enabled local routing for applicable tasks using managed project guidance. No hooks, model replacement or forced background invocations.
- Persistent project and global pause/stop/resume/status controls; automatic route and explicit manual mode honor the effective state. Existing search remains a diagnostic command.
- Content-addressed installed runtimes and guarded, reversible instruction blocks; no overwrite of edited adapters or guidance.
- Dynamic `--version` read from `package.json` and a clear Node.js 24+ error before loading `node:sqlite`.
- Cross-scope, offline package and provider-discovery regression checks. Historical discovery-token results are not claims about this updated setup.

## 0.6.1

Use v0.6.1 for guided setup. The earlier v0.6.0 tag points to the 0.5.0 code.

- Start with a single npx command. Preview local libraries, choose a client and confirm before saving.
- Run generated adapters from a project or user runtime that survives npm cache cleanup.
- Test the packaged CLI offline on Windows and Linux through the CI workflow.
- Review [36 additional evaluation cases](docs/adoption.md) and the terminal demonstration.
- SkillTree code is available under the [MIT license](LICENSE). External skill libraries retain their own licenses.

Existing checkout installations can continue to use their original commands. No index migration is required from 0.5.0.

## 0.5.0

Added cross-library routing, provenance, duplicate filtering, compatibility checks, partial scans and configurable output budgets.

## 0.4.0

Published measured discovery token counts for a local Codex CLI benchmark.
