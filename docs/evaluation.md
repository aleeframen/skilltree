# SkillTree 0.3.1 · Evaluation guide

## What was measured locally

The [scaling graph](assets/skilltree-scaling.svg) compares estimated discovery tokens for native Codex and isolated SkillTree using the v0.3.0 Windows measurements. Each estimate divides the UTF-8 byte count by four and rounds up. The SkillTree series includes one modeled lookup. Actual end-to-end token use and billing remain unmeasured.

| Skills | Native user entries visible | Native est. tokens | With SkillTree est. tokens | Fewer est. tokens |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 10 | 1,583 | 1,062 | 32.9% |
| 25 | 25 | 2,814 | 1,062 | 62.3% |
| 50 | 50 | 4,753 | 1,062 | 77.7% |
| 100 | 100 | 6,275 | 1,065 | 83.0% |
| 250 | 250 | 7,564 | 1,075 | 85.8% |
| 500 | 456 | 7,332 | 1,081 | 85.3% |
| 1,000 | 452 | 7,335 | 1,084 | 85.2% |
| 2,000 | 442 | 7,349 | 1,085 | 85.2% |
| 3,727 | 445 | 7,340 | 1,085 | 85.2% |

The native list flattened as Codex shortened its entries and omitted some skills. Adding the router to the same project folder as all 3,727 skills left it out of the visible listing. Treat this as a failed coexistence setup. In a different layout or client version the result may change.

### Method

- The scanner produced 3,727 eligible skills. The first eight targets in bench/cases.mjs appear in every subset. Other entries come from a deterministic nested sample with seed 117. This is a single sample per size, not a population estimate.
- Each temporary project contains copies of skill names and descriptions, without original executable content. Temporary Codex homes mask the global collection. Running debug prompt-input gives the UTF-8 length of the skills section including built-ins. Counting file references and subtracting the baseline gives the visible user entries. Using only configuration masks for sampling was unreliable, so those preliminary runs were discarded.
- The isolated list was rendered once. Its 3,410 bytes are common to every size. For each size add 635 bytes of adapter text and the average command plus compact results for eight targeted prompts and ten controls. At full size the latter averaged 292 bytes. The test uses the original local paths in the shortlist. Agent summaries and filesystem paths can differ.
- Each query uses adaptive routing, with three results at most. All eight anchored tasks had an accepted top-three result at all sizes. The ten controls produced no suggestions. These small regression probes cannot estimate general accuracy. Local warm timings cover five sweeps after building the index. They exclude the model, process startup, scanning, SQLite and final file eligibility checks.
- The HTML report opens in token view. Select **Show measured bytes** to inspect the underlying text sizes. File paths and punctuation can skew it substantially. Tool protocol, specialist instructions, repeated turns, cached context and answers are excluded.
- The separate four-arm Codex pilot preflight exposed the intended fixtures. Running the real CLI lookup found all six target files and suggested one unnecessary file on four controls. There were no paid host trials. Claude behavior was tested with simulated logs only.

[Raw renders](../bench/data/renders.json) · [Results](../bench/data/results.json) · [Preflight](../bench/data/preflight.json)

## Reproduce offline

Run from the checkout with Node 24+. Initialize once against a trusted local collection. Skip init if you already have an index. On Windows, provide the full path to the native executable when it is outside PATH.

```powershell
node --test
node skilltree.mjs init "$HOME\.agents\skills"
$bin = (Get-Command codex.exe).Source
node skilltree.mjs evaluate --scaling --bin $bin --out .skilltree-eval/scale
node skilltree.mjs report .skilltree-eval/scale/results.json --html --out .skilltree-eval/replay
```

On systems where codex is on PATH, omit --bin for scaling. The local CLI must support debug prompt-input in the expected JSON format. Use an account without other managed skills. The benchmark leaves scratch homes for inspection, prints their location and never edits global settings. Temporary folders can contain private metadata. Keep them out of Git and remove them after inspection. A report can also be regenerated from the included results.json file without an index or CLI.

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
