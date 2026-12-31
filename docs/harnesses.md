# Portable harness setup

SkillTree is an offline, Node 24+ skill *router*, not a model or a replacement for your host's permissions. A selected skill is still read and executed through the host's ordinary tools. Use trusted collections and consent to the host's file or terminal access as usual.

## Install on the agent's machine

From this checked-out SkillTree repository (before publishing a new release):

```sh
node skilltree.mjs --project "/path/to/app" setup "/path/to/trusted-skills" --yes --client t3code
```

Leave out --yes for a guided, confirmed setup. With an initialized project you can run install instead:

```sh
node skilltree.mjs --project "/path/to/app" install t3code
```

The adapters and managed guidance reference a content-addressed local copy of SkillTree under .skilltree; they keep working after the temporary npm cache is removed. No authentication or API key is needed for SkillTree. No remote model call is made by its router. Existing library roots, native skills, host configs, plugins, user instructions and permission settings are not replaced.

| Client choice | Project skill location | Default routing guidance |
| --- | --- | --- |
| codex, agents, opencode | .agents/skills/skilltree-router/SKILL.md | AGENTS.md |
| claude | .claude/skills/skilltree-router/SKILL.md | CLAUDE.md |
| both, t3code | both locations above | AGENTS.md and CLAUDE.md |
| gemini | .agents/skills/skilltree-router/SKILL.md | GEMINI.md |

Use agents for another host that discovers the shared Agent Skills path; if it uses a different location, point the host's skill importer at the generated skill folder on the same machine. Copy the concise managed guidance to that host's supported instructions mechanism if desired. Compatibility depends on the host supporting local files and Node shell execution. A copy of the Markdown file alone on a different machine will not work without the local runtime/index. Project paths with shell metacharacters are refused rather than putting unsafe paths into commands.

Global setup with --global --client codex, claude, both, t3code or gemini defaults to the user's .agents/skills or .claude/skills, and .codex/AGENTS.md, .claude/CLAUDE.md or .gemini/GEMINI.md as appropriate. Custom CODEX_HOME, CLAUDE_CONFIG_DIR, or other custom provider roots are not modified automatically; prefer per-project setup or configure provider discovery yourself. Use one adapter scope per worktree/project. A separate worktree needs project setup again or user-global setup on the same machine.

Installation adds a clearly marked, small instructions block only to the supported host guidance files, preserving text outside it. An edited SkillTree skill or block, nonregular/symlinked target, or nonempty AGENTS.override.md causes preflight to stop before installing. If you want only native skill discovery, install with --skill-only (does not add managed guidance). This doesn't remove prior installed guidance: restore first, then reinstall skill-only. Do not commit the generated machine-specific adapters, index or managed guidance block into your project. Restore reverses exact generated content without touching user instructions.

## T3 Code

T3 Code drives its installed providers on the host computer. Choose the project/worktree's actual working directory, then set up SkillTree on that machine using --client t3code. This is an alias for the Codex and Claude provider adapters; it does not edit T3 Code's settings, provider settings, model or database. Open the project in T3 Code and choose a compatible provider. Start a new session or run **Restart agent session** in the web/desktop command palette. Type the native skill mention $skilltree-router where the provider lists it.

T3 Code can pass provider commands and skill mentions; plain chat works even when a slash-alias is not exposed. For example, type “SkillTree stop for this project.” A compatible agent then invokes the local command. This is not a custom built-in T3 Code slash command. Native discovery may differ by provider/version, custom config root and skill visibility settings. Check [T3 Code messages and context](https://t3.codes/docs/composer) and [tools and skills](https://t3.codes/docs/tools).

[OpenCode skills](https://opencode.ai/docs/skills/) recognizes .agents/skills and its [instructions](https://opencode.ai/docs/instructions/) support AGENTS.md. [Gemini CLI skills](https://geminicli.com/docs/cli/using-agent-skills/) recognizes .agents/skills, while [GEMINI.md](https://geminicli.com/docs/cli/gemini-md/) loads context. Gemini or another tool may ask for activation or access approval. Codex's [AGENTS.md guide](https://learn.chatgpt.com/docs/agent-configuration/agents-md) and [skills guide](https://learn.chatgpt.com/docs/build-skills), and Claude's [skill guide](https://code.claude.com/docs/en/skills), explain their native discovery. These are provider-compatible templates, not a guarantee that every agent GUI exposes the same controls.

## Default routing and controls

After setup, supported native instruction discovery asks the provider to consult SkillTree on substantive work when a specialist might help, then again for a different task phase if warranted. Trivial requests, already-routed tasks, missing skills or unavailable tools should proceed without a lookup. A single route returns at most three results by default, using the configured budget or a conservative 2048-byte response ceiling (exact token counting is optional). It never sends raw prompts to SkillTree: the adapter asks for a short, nonsensitive query. It does not automatically read every skill. Modern model skill-list truncation, context compaction, instruction precedence, permission denial and model judgment can prevent activation. No background processes, forced hooks or prompt interception are installed.

From the **project root** or one of its subdirectories you can use these persistent commands:

```sh
node /path/to/skilltree/skilltree.mjs status
node /path/to/skilltree/skilltree.mjs pause
node /path/to/skilltree/skilltree.mjs stop
node /path/to/skilltree/skilltree.mjs resume
node /path/to/skilltree/skilltree.mjs inherit
```

The same commands work through the installed `skilltree` executable, or the runtime path inside the adapter.

| Control | Automatic `route` | Explicit `route --manual` |
| --- | --- | --- |
| default / resume | enabled | enabled |
| pause | off | enabled |
| stop | off | off |
| inherit | remove local override, still respect global state | respects global state |

For example, explicit manual routing while paused:

```sh
node /path/to/skilltree/skilltree.mjs route --manual -- review a database migration
```

All routes emit compact JSON. If disabled or no index exists, the result is an empty list. Invalid control state or other local failure exits with a diagnostic rather than silently overriding permissions; the agent can proceed without SkillTree. The original explicit `search` and `explain` commands are unchanged diagnostic reads, not agent-routed skill activations.

For user-wide controls add --global, such as `skilltree --global stop`. A global stop blocks routing in all projects; a project resume does not override it. A global pause blocks automatic routing everywhere. If another project is stopped, resume that project separately. The nearest initialized/control project scope (or Git root) is used, falling back to a global index only if no local index exists. Use --project to select a specific project from the CLI. Settings persist in .skilltree/routing.json and are not changed by status, route, setup reruns or restore. No remote settings are touched.

In agent chat, use “SkillTree pause,” “SkillTree stop,” “SkillTree resume,” or “SkillTree status.” The router explicitly interprets these as user control requests when the host passes the message/skill. Claude users can also say /skilltree-router stop; Codex and relevant T3 Code providers can mention $skilltree-router stop. If the agent cannot run a command or the host doesn't recognize its mention, use the terminal commands above. Stops apply to subsequent routing calls; they do not cancel running tasks, unload instructions already in a conversation, or disable native unrelated skills. Start a fresh session if needed.

## Upgrade / restore

Rerunning setup upgrades an exact recognized generated v0.6.1 adapter, leaves prior runtimes intact, and preserves chosen routing state. Unrecognized older or customized adapters and edited instruction blocks are not replaced, even when restoring. Review the files yourself before replacing them.

```sh
node skilltree.mjs --project "/path/to/app" restore t3code
```

The index, routing state and managed runtime stay on disk intentionally; no libraries are deleted. Shared adapter aliases (agents, codex, opencode, t3code) target the same artifacts: choose the relevant host profile and restore it before switching when appropriate.

## Validation and measurement

The automated suite exercises generated provider files, actual local CLI routing, offline packaged runtime, project/global precedence, pause/manual and stop behavior, nested Git scopes, safe upgrade and preservation of custom/symlinked files. The implementation also renders a fresh disposable project with Codex CLI's local debug prompt command to check that the provider sees both the router and managed instructions. This is discovery, not a billed model call or proof of automatic activation. The T3 Code UI, a live Claude/OpenCode/Gemini session, and every provider version require separate end-to-end testing.

The published discovery token studies measure a historical Codex version and historical adapter with one lookup, not the new managed guidance or total agent task cost. [GPT-6 Astra guidance](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra) (September 11, 2026) encourages precise descriptions, progressive disclosure and removing excessive scaffolding. Keep the routing policy small, evaluate abstention, and measure real task outcomes on each model rather than making every prompt load more instructions.
