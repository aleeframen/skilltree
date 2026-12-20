<div align="center">

<img src="docs/assets/skilltree.svg" width="112" alt="SkillTree branching path">

# SkillTree

**Find the right local skill for a task in Codex or Claude Code.**

Index one folder or thousands of skills. Search in plain language, see why a skill matched,<br>
and open the original instructions without moving the files.

![Version](https://img.shields.io/badge/version-0.3.1-18354a?style=flat-square)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-187953?style=flat-square)
![Runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-187953?style=flat-square)
![Status](https://img.shields.io/badge/status-experimental-96600d?style=flat-square)

[Quick start](#quick-start) · [Agent setup](#agent-setup) · [Benchmarks](#benchmarks) · [Guide](docs/guide.md)

</div>

## Quick start

With **Node.js 24 or newer**, try the two included examples. No package installation or API key is required.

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

## Agent setup

From the checkout, point SkillTree at an existing project and a collection you trust.

```sh
node skilltree.mjs --project "/path/to/app" init "/path/to/skills"
node skilltree.mjs --project "/path/to/app" install both
```

Open a fresh session in that project. Use `install codex` or `install claude` for one client.

| Client | Example request |
| --- | --- |
| Codex CLI | `$skilltree-router review a database migration` |
| Claude Code | `/skilltree-router review a database migration` |

The host decides when to invoke the router automatically. Keep the checkout in place while the adapters are installed. See [global setup](docs/guide.md#install-across-local-projects) for a shared user index.

## How it works

1. **Index.** SkillTree reads local `SKILL.md` files, assigns overlapping groups and stores metadata in SQLite. Changed files are reclassified on refresh.
2. **Rank.** Adaptive search scores names, descriptions and category matches. It falls back to other groups and can return an empty list when the evidence is weak.
3. **Select.** The adapter returns a compact shortlist. The agent can read the selected file in its original directory. Review unfamiliar skills before using them.

## Benchmarks

![Estimated discovery tokens by skill count. At 3,727 skills, native Codex used an estimated 7,340 tokens versus 1,085 with SkillTree.](docs/assets/skilltree-scaling.svg)

At 3,727 skills, estimated discovery tokens fell from **7,340 with native Codex to 1,085 with isolated SkillTree** (85.2% fewer). We estimated one token per four UTF-8 bytes and included one modeled lookup. The [evaluation guide](docs/evaluation.md) covers all nine sizes and explains how to measure actual model usage.

On Windows with **3,727 indexed skills**, we tested 163 tasks with known targets and 55 unrelated requests. The right mode depends on how often you want the router to abstain.

| Mode | Accepted skill in top 3 | Unwanted suggestions |
| --- | ---: | ---: |
| Name overlap baseline | 50.3% | 87.3% |
| Hybrid | 92.6% | 27.3% |
| **Adaptive (default)** | **82.2%** | **5.5%** |
| Strict hybrid | 74.8% | 1.8% |

These tests measure retrieval. They do not establish an improvement in model answers or billed tokens. Adding the router alongside native discovery can increase context use. See the [isolated profile comparison](bench/TOKENS.md) before optimizing for context size.

[Full results](docs/benchmarks.md) · [Methodology](bench/README.md) · [Raw data](bench/windows-v2.json)

## Development

```sh
node --test
node skilltree.mjs benchmark --cached
```

Run the benchmark after initialization. It scores only installed targets, so the two examples alone cannot reproduce the full evaluation. See [Contributing](CONTRIBUTING.md) for test and privacy guidelines.
