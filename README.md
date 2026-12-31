<div align="center">

<img src="docs/assets/skilltree.svg" width="112" alt="SkillTree branching path">

# SkillTree

**Find the right local skill for a task across coding-agent harnesses.**

Search thousands of skills in plain language and open the original instructions.<br>
In a v0.4.0 Codex CLI benchmark with 3,727 skills, isolated SkillTree used<br>
**89.4% fewer discovery tokens** across 218 searches. [See the measurements](#benchmarks)

![Version](https://img.shields.io/badge/version-0.6.1-18354a?style=flat-square)
[![CI](https://github.com/aleeframen/skilltree/actions/workflows/test.yml/badge.svg)](https://github.com/aleeframen/skilltree/actions/workflows/test.yml)
[![MIT](https://img.shields.io/badge/license-MIT-187953?style=flat-square)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-187953?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-187953?style=flat-square)
[![Codex CLI discovery benchmark](https://img.shields.io/badge/Codex_CLI-benchmarked-187953?style=flat-square)](docs/evaluation.md)

[Quick start](#quick-start) · [Agent setup](#agent-setup) · [Benchmarks](#benchmarks) · [Guide](docs/guide.md)

</div>

![SkillTree finding Docker Compose and Redis instructions across 3,727 local skills](docs/assets/demo.gif)

## Quick start

With **Node.js 24+ and Git**, open a trusted project and run the setup wizard from the tagged release.

```sh
npx --package=github:aleeframen/skilltree#v0.6.1 skilltree setup
```

The tagged release supports Codex and Claude Code. This repository's next update extends the same setup to T3 Code and other Agent Skills hosts. Pick the folders you trust, choose adapters, and confirm. The wizard keeps existing settings and stores a local copy of the router. Start a new agent session after setup. [Setup options](docs/guide.md#guided-setup) · [Release notes](CHANGELOG.md)

**No skill library yet?** Try the two bundled examples without an API key.

```sh
git clone https://github.com/aleeframen/skilltree.git
cd skilltree
node skilltree.mjs init examples
node skilltree.mjs search "review a database migration"
```

The first line of the result identifies the skill and its groups. The next line gives the path to its instructions.

```text
migration-review  [Databases]
```

Add a directory containing one skill or a collection of folders. A single command can register several sources.

```sh
node skilltree.mjs add "/path/to/skills"
node skilltree.mjs groups
node skilltree.mjs explain "review a database migration"
```

Already have local skills? Skip the examples and run `node skilltree.mjs init` once to discover existing user and project folders. The [guide](docs/guide.md) covers custom groups, manual overrides and refresh behavior.

## Working across libraries

Version 0.5.0 tracks authors and sources, filters repeated instructions from search results and supports a response budget. Refresh one library or check a proposed combination before opening the instructions.

```sh
node skilltree.mjs scan "/path/to/skills"
node skilltree.mjs search --root "/path/to/skills" --budget 500 "review a migration"
node skilltree.mjs check migration-review schema-audit
```

The budget uses a conservative UTF-8 byte ceiling by default. Add `--vocab FILE` for an exact local o200k_base token count. Compatibility checks rely on declared metadata. [Configuration and limits](docs/guide.md#multiple-libraries)

## Agent setup

From the checkout, point SkillTree at an existing project and a collection you trust.

```sh
node skilltree.mjs --project "/path/to/app" init "/path/to/skills"
node skilltree.mjs --project "/path/to/app" install both
```

Or install directly into a T3 Code project's working directory, using this checkout's CLI on the machine that runs T3 Code:

```sh
node skilltree.mjs --project "/path/to/app" setup "/path/to/trusted-skills" --yes --client t3code
```

| Client | Installed support / example request |
| --- | --- |
| Codex CLI / desktop | `$skilltree-router review a database migration` |
| Claude Code | `/skilltree-router review a database migration` |
| T3 Code | Select your Codex/Claude provider in a fresh session, then `$skilltree-router review a database migration`. |
| OpenCode / common Agent Skills hosts | `install opencode` or `install agents` uses the shared .agents/skills directory. |
| Gemini CLI | `install gemini` uses .agents/skills and GEMINI.md guidance. |

Once installed, concise managed project instructions request a local SkillTree lookup by default when a substantive task or new phase could benefit. A lookup can return no match; the agent reads only the relevant original skill. No perpetual background calls or model/API changes. The harness still controls permission, instruction loading and tool invocation; no promise that every turn runs the skill. See [provider setup and limits](docs/harnesses.md).

Pause, stop, resume or check SkillTree in the same project:

```sh
node /path/to/skilltree/skilltree.mjs pause     # Automatic routing off; explicit manual lookup allowed
node /path/to/skilltree/skilltree.mjs stop      # Automatic and explicit routed lookup off
node /path/to/skilltree/skilltree.mjs resume    # Re-enable the project setting
node /path/to/skilltree/skilltree.mjs status    # Inspect effective project and global state
```

In chat, say “SkillTree stop” or invoke the router skill with `stop` where the host supports it. In T3 Code/Codex, use `$skilltree-router stop`; in Claude Code, `/skilltree-router stop`. These are agent requests to run the local control, not arbitrary native slash-command extensions. Use the CLI for deterministic results. Add `--global` for user-wide state. [Global setup](docs/guide.md#install-across-local-projects).

## How it works

1. **Index.** SkillTree reads local `SKILL.md` files, assigns overlapping groups and stores metadata in SQLite. Changed files are reclassified on refresh.
2. **Rank.** Adaptive search scores names, descriptions and category matches. It falls back to other groups and can return an empty list when the evidence is weak.
3. **Select.** The adapter returns a compact shortlist. The agent can read the selected file in its original directory. Review unfamiliar skills before using them.

## Benchmarks

The original 3,727 skills came from [Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills). Thanks to **sickn33**, the collection's contributors and the original skill authors. [Collection details and credits](docs/evaluation.md#benchmark-collection)

### Fresh CLI checks on the pre-release build

On 24 new tasks, the first result matched an accepted skill **16 times** and the first three contained one **17 times**. Two of 12 unrelated prompts received suggestions. These are author-written regression checks on the same library. [See every case and the reproduction steps](docs/adoption.md).

### How well does routing work across libraries?

In v0.5.0, we added six samples each from [Anthropic](https://github.com/anthropics/skills) and [OpenAI](https://github.com/openai/skills). The intended skill from the correct source appeared in the top three for **9 of 12 requests** across 3,739 entries and **12 of 12** when searching only the intended six-skill library. One mixed search returned a matching name from another source.

The [retrieval comparison](docs/libraries.md) also tests AAS Core's literal search on the same 3,727 names and descriptions. It separates short keyword searches from full task descriptions.

### How much text does the model need to find a skill?

We counted the Codex CLI skill list and the text of actual SkillTree searches with `o200k_base`. At 3,727 skills, native discovery exposed 445 user skills. Isolated SkillTree could search the entire catalog.

| Discovery text per task | Tokens |
| --- | ---: |
| Native Codex skill list | 10,030 |
| Isolated Codex skill list | 804 |
| SkillTree adapter | 148 |
| Search command and output, mean of 218 searches | 112 |
| **Isolated total** | **1,064** |

That saved **8,966 discovery tokens per task** in the historical one-lookup comparison; the new managed guidance and current model/harness versions have not been measured. The result requires [isolated discovery](bench/TOKENS.md). Simply installing the router beside a large collection can leave it out of the visible list.

![Discovery tokens by collection size for native Codex and isolated SkillTree](docs/assets/skilltree-scaling.svg)

The graph repeats the same 18 queries at nine sizes. Its full-size mean is 1,046 tokens. The table uses a separate, broader set of 218 queries. Neither experiment measures total model usage, response time or cost. [Reproduce the benchmark](docs/evaluation.md) or run `node bench/verify.mjs` to check the published arithmetic and graph.

### How often does the router find the right skill?

On Windows with **3,727 indexed skills**, we tested 163 tasks with known targets and 55 unrelated requests. The right mode depends on how often you want the router to abstain.

| Mode | Accepted skill in top 3 | Unwanted suggestions |
| --- | ---: | ---: |
| Name overlap baseline | 50.3% | 87.3% |
| Hybrid | 92.6% | 27.3% |
| **Adaptive (default)** | **82.2%** | **5.5%** |
| Strict hybrid | 74.8% | 1.8% |

The default CLI returned an accepted skill for 134 of 163 targeted searches and made three unwanted suggestions on 55 controls. The name-overlap baseline above is a simple ranking algorithm. Native Codex answer quality was not evaluated.

[Full results](docs/benchmarks.md) · [Methodology](bench/README.md) · [Raw data](bench/windows-v2.json)

## Using SkillTree with Agentic Awesome Skills

[AAS Core](https://github.com/sickn33/agentic-awesome-skills/blob/main/docs/users/aas-core.md) can search the AAS catalog, compare candidates and validate a selection. If you already use it for that workflow, you can skip installing a second router.

Use SkillTree when you want one local ranking across AAS, private team skills and standalone folders. Point it at an existing checkout instead of copying skills into each client's discovery directory.

```sh
node skilltree.mjs init "/path/to/agentic-awesome-skills/skills" "/path/to/team/skills"
node skilltree.mjs duplicates
```

For an initialized project, use `add` in place of `init`. The duplicates command flags shared names and matching instruction bodies and leaves the files intact.

The token graph compares SkillTree with native Codex discovery only.

## Development

```sh
node --test
node skilltree.mjs benchmark --cached
```

Run the benchmark after initialization. It scores only installed targets, so the two examples alone cannot reproduce the full evaluation. See [Contributing](CONTRIBUTING.md) for test and privacy guidelines.
