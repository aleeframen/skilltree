# SkillTree 0.4.0 · Discovery benchmark

## What the benchmark establishes

For a 3,727-skill collection, the native Codex skills section contained **10,030 tokens**. Isolated SkillTree used **1,064 tokens on average** for the corresponding discovery components across 218 searches. That is **89.4% less discovery context** for one lookup.

The test counts ordinary text with the o200k_base vocabulary. It does not measure how many calls an agent chooses to make, whether it completes tasks faster or how many tokens a provider bills. A different host version, skill mix, working directory, model or number of lookups can change the result. These numbers apply to Codex CLI only.

## Benchmark collection

**Source** — Agentic Awesome Skills contributors, [Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills), maintained by sickn33. Credit also goes to the [original skill authors](https://github.com/sickn33/agentic-awesome-skills/tree/main/skills). See the project's [citation guidance](https://github.com/sickn33/agentic-awesome-skills/blob/main/docs/research/README.md#how-to-cite) and [licensing notes](https://github.com/sickn33/agentic-awesome-skills#license).

The local snapshot contained 3,727 indexed names. We used names and descriptions for discovery and scored returned names against the task lists. We did not execute the specialist instructions or redistribute the collection. The benchmark compared native Codex discovery with isolated SkillTree. AAS Core was not an evaluation arm.

The original install did not preserve a verified upstream tag or commit in the benchmark records. To check a local index against the saved full-size benchmark index, run `node bench/verify.mjs --index .skilltree/index.sqlite`. It compares a SHA-256 digest of the sorted name and description pairs. This checks metadata only. Paths, groups, skill bodies and the upstream revision are outside the digest. Future runs should record the release tag, full commit and selected relative paths alongside the private index.

All names were unique. Two pairs shared descriptions. After removing front matter and trimming whitespace, the instructions matched for `internal-comms-community` and `internal-comms-anthropic`, but differed for `reel-zach-3d-films` and `reel-zach-d-films`. We retained all four entries because identical descriptions alone cannot establish that two skills are interchangeable.

## Two experiments

The [scaling chart](assets/skilltree-scaling.svg) uses eight targeted prompts and ten unrelated controls per collection. The same prompts appear at every size. The token range shows the smallest and largest individual routed result, including the fixed section and adapter. A single native section was captured for each size.

| Skills | Native user entries shown | Native tokens | SkillTree mean | SkillTree range | Reduction |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 10 | 1,543 | 1,016.11 | 998 to 1,043 | 34.1% |
| 25 | 25 | 2,862 | 1,016.11 | 998 to 1,043 | 64.5% |
| 50 | 50 | 4,965 | 1,016.11 | 998 to 1,043 | 79.5% |
| 100 | 100 | 5,866 | 1,019.22 | 998 to 1,094 | 82.6% |
| 250 | 250 | 8,332 | 1,031.5 | 998 to 1,104 | 87.6% |
| 500 | 456 | 10,021 | 1,038.28 | 998 to 1,106 | 89.6% |
| 1,000 | 452 | 9,916 | 1,042.67 | 998 to 1,102 | 89.5% |
| 2,000 | 442 | 10,033 | 1,046 | 998 to 1,107 | 89.6% |
| 3,727 | 445 | 10,030 | 1,045.94 | 998 to 1,099 | 89.6% |

At full size, a separate 218-query panel covered 163 target tasks and 55 unrelated controls. Native discovery used the same 10,030-token list throughout. The isolated skill section contained 804 tokens, including built-ins. The adapter added 148. The search command and stdout together averaged 112. The resulting per-query totals ranged from 999 to 1,127. The broader task mix explains why the full-size chart and the headline have slightly different means.

The larger panel returned an accepted skill among the first three for 134 of 163 tasks. Three controls received unwanted recommendations. The native list exposed 445 user entries, while the router could search all 3,727. Searchability does not ensure retrieval. The graph's eight fixed targets were deliberately included at each size and are a weaker accuracy test.

## Measurement protocol

1. Use 3,727 eligible local skills. Anchor the first eight targets in [cases.mjs](../bench/cases.mjs) and shuffle the remainder using seed 117. Form nine nested subsets. The separate panel uses [panel.mjs](../bench/panel.mjs) followed by [extras.mjs](../bench/extras.mjs) and the unrelated controls in panel.mjs.
2. Use temporary Codex homes to mask global discovery. Each native project contains skill names and descriptions without original executable bodies. Run `codex debug prompt-input` and extract the skills section. Subtract the built-in entry count from the visible entry count. The isolated project contains only the router alongside host defaults. Reuse its section for every size. In a separate coexistence check, Codex omitted the router when all 3,727 skills shared the project folder.
3. On Windows with Codex CLI 0.144.0-alpha.4, rerender the 12 local profiles from the previous experiment. Verify that byte sizes, visible entry counts and router visibility agree with the earlier captures. The new run counts actual text rather than deriving token counts from byte length. The rerun uses the existing profiles. A fresh run recreates the same design with new paths.
4. Build a separate SQLite index for each subset. Run the Node CLI once per query with compact JSON output and a warm disk cache. Pass sanitized words as arguments without a shell. Count the adapter command as displayed, substituting the sanitized query. Count its captured stdout, including the trailing newline. The command is constructed by the benchmark and the CLI is actually executed. No model generated the command.
5. Count each component separately. Add the isolated skills section, adapter, command and stdout. Compute the percentage as 100 × (1 − mean routed tokens / native tokens), rounding only for display. Across both panels there are 380 calls. Entries in the [lookup records](../bench/data/counted/lookups.json) contain counts and correctness flags, without private file paths, skill content or model transcripts.
6. Exclude user messages, system instructions outside the skills section, selected specialist files, tool protocol, later turns, cached billing and model output. This is a controlled one-search comparison. No result about end-to-end task cost, time or model performance follows from these counts.

## Verify or rerun

Run `node bench/verify.mjs` from the checkout to check the [saved renders](../bench/data/counted/renders.json), [lookup records](../bench/data/counted/lookups.json), [summary](../bench/data/counted/results.json) and SVG against one another. This replays the calculations without provider access. It does not retokenize private source text. To regenerate a local HTML report, run the following command.

```sh
node skilltree.mjs report bench/data/counted/results.json --html --out .skilltree-eval/replay
```

A new measurement needs Node.js 24+, the Codex CLI with debug prompt-input, a trusted collection containing the benchmark targets and the original [OpenAI vocabulary](https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken). The vocabulary is not bundled. The [counter](../bench/o200k.mjs) checks the SHA-256 value published in [OpenAI's encoding definition](https://github.com/openai/tiktoken/blob/main/tiktoken_ext/openai_public.py), then checks three token sequences from the [OpenAI Cookbook](https://developers.openai.com/cookbook/examples/how_to_count_tokens_with_tiktoken). It implements ordinary-text byte-pair encoding locally. No byte estimate is substituted if validation fails.

In PowerShell, skip init if your catalog already exists. Set the executable path manually if Codex is outside PATH.

```powershell
node skilltree.mjs init "$HOME\.agents\skills"
$bin = (Get-Command codex.exe).Source
$vocab = Join-Path $env:TEMP "o200k_base.tiktoken"
Invoke-WebRequest -Uri "https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken" -OutFile $vocab
$env:SKILLTREE_TEST_VOCAB = $vocab
node --test
node skilltree.mjs evaluate --scaling --bin $bin --vocab $vocab --out .skilltree-eval/counted
```

The command without --vocab retains the legacy byte estimate. Full runs can take several minutes. Temporary indexes, configuration files and profile directories contain private paths and metadata. Keep them outside Git. The original third-party collection is not redistributed. Without an identical collection and paths you can reproduce the procedure but should expect different totals.

## Paired pilot

The default is a plan with no provider calls. Preflight builds temporary profiles, checks the installed client version, checks skill visibility on Codex, and executes ten local lookups. Claude has no equivalent visibility check here. Use --size to select the number of background skill descriptions. Six synthetic specialist files are added on top of that number.

```powershell
node skilltree.mjs evaluate --pilot --host codex --size 10
node skilltree.mjs evaluate --pilot --host codex --bin $bin --preflight --size 10
```

All four conditions receive the same questions. Baseline has no added skills. Native sees the collection directly. Both sees the same collection plus the router. Routed sees only the router with access to the index. Live mode rejects a Codex setup when the router or a sentinel skill is unexpectedly missing or visible. The order of questions and conditions is seeded and shuffled. Each call starts a new ephemeral session. Profiles are reused per arm. Provider caching and client state can still affect timing.

**Only the next command makes provider requests.** It runs 40 calls per repeat and can incur charges. Use an isolated account and a reviewed collection. Skill metadata and tasks may be sent to the provider. Set CODEX_API_KEY or ANTHROPIC_API_KEY privately in your environment. Use an absolute native executable path and a model available to your account. A ChatGPT desktop login alone is insufficient for this runner. Never put secrets into a command line, log or report.

```powershell
node skilltree.mjs evaluate --pilot --host codex --bin $bin --model YOUR_MODEL --live --size 10 --repeats 1 --out .skilltree-eval/live
```

For Claude Code replace codex with claude and supply its executable and model. If the native client fails, the trial aborts. Completed rows remain in trials.jsonl in the private work directory. Use a new output directory for every run. Do not pool unlike models, collection sizes or client versions.

## Interpretation

The pilot scores exact answers to six fictional policy questions and four ordinary controls. Each completed trial records input, output, cached input, reasoning where available, elapsed time, tool calls, observed router invocation and success. Input already includes cached reads and output already includes reasoning. Cache creation and reads are added for Claude's separate counters. These are token counts, not prices.

The HTML report includes totals, success rates, tokens per success, p50/p95 and paired differences. The 95% intervals use 4,000 seeded bootstrap samples clustered on task. A negative difference favors the compared arm for time and tokens. Check the success-rate difference separately. A lower token count from failed or skipped work is not evidence of greater efficiency.

Ten tasks are a smoke test. Before claiming model-wide savings, repeat with independent representative tasks, executable correctness tests and matched models. Report failed runs, activation rates, task success, cached and uncached tokens separately. Do not present this single-turn pilot as a multi-turn coding benchmark.

## Model-aware outcome evaluation

For newer model/harness comparisons beyond the historical discovery metrics, use the separate [model-aware benchmark](model-aware.md). It measures paired task outcomes, total reported usage, elapsed time, skill-selection evidence and optional dated-rate cost estimates without changing the saved discovery studies. Dry-run plans and Codex local discovery preflight are offline; live model usage is separately opt-in.
