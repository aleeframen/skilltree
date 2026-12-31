# Model-aware outcome benchmarks

The historical SkillTree benchmark measures routing recall and discovery overhead. It does not establish whether a newer agent completes a real task correctly, uses fewer **total** tokens, or is less expensive. This separate runner compares outcome, observed skill selection, time, and reported usage for each explicitly chosen model/harness profile.

**No live scores are included.** Local preflight and synthetic runner tests exercise the harness, not model ability. Use the live benchmark to collect your own model-specific measurements. Existing discovery reports remain unchanged.

## 1. Choose model profiles and the experiment size

Node.js 24+ is required. Obtain model identifiers from the provider's current catalog, specify a compatible installed executable, and pin the same model, effort and service tier in both arms. The benchmark does not choose a substitute model. Use a disposable VM/OS account with only the required provider executable and no user projects or managed extensions. Do not run a live trial using your signed-in personal agent profile.

Example config (replace the placeholder IDs and absolute executable paths with model IDs and binaries **you can actually use**):

```json
{
  "seed": 42,
  "repeats": 2,
  "distractors": 64,
  "timeoutMs": 90000,
  "profiles": [
    {
      "id": "codex-model-a",
      "host": "codex",
      "bin": "/absolute/path/to/codex",
      "model": "YOUR_EXACT_CODEX_MODEL_ID",
      "effort": "medium"
    },
    {
      "id": "claude-model-b",
      "host": "claude",
      "bin": "/absolute/path/to/claude",
      "model": "YOUR_EXACT_CLAUDE_MODEL_ID",
      "effort": "medium"
    }
  ]
}
```

Optional fields: `tasks` containing task IDs to select a subset, `tier` for Codex, `maxBudgetUsd` for Claude's estimated per-trial cap, and `rates` for a profile's verified prices. Use one profile per model/effort/harness combination. The default plan includes eight tasks, two conditions and two repeats = 32 trial invocations per profile. A one-repeat, two-task pilot uses just four invocations/profile:

```json
{"tasks":["retry-schedule","control-logic"],"repeats":1}
```

Merge that subset into the config alongside profiles. Exact plan size, not a guess, is printed by dry run.

```sh
node bench/model-aware.mjs --config /path/to/config.json
```

This does **not** run providers, inspect credentials, make API calls or create model sessions. It reports the requested schedule, versioned task/corpus/source hashes, local runtime and requested model/effort/tier identities. If newer model families or other effort settings are of interest, include separate profiles instead of letting the runner alter defaults during a trial.

## 2. Local discovery preflight (no model call)

```sh
node bench/model-aware.mjs --config /path/to/config.json --preflight
```

For Codex profiles this runs the installed CLI's local `debug prompt-input` renderer with an isolated, unsigned-in temporary profile. It checks that the native arm sees synthetic specialists without the router, and the routed arm sees the router without the corpus in native discovery. It reports rendered discovery bytes and visible target entries; native truncation at large corpus sizes is recorded, not treated as a failed task. Other profiles are marked not supported for this specific debug command. This is **discovery evidence only** and does not measure model success.

## 3. Explicit live model trials

Run only after reviewing the plan, agreeing to the possible API charges, and supplying the applicable API key through the environment of your isolated account. The benchmark does not read or copy existing login files, authenticate accounts, install tools, or change the environment's saved settings.

- Codex: provide `CODEX_API_KEY` for an authorized API run, not a saved personal login. The runner uses an ephemeral read-only `codex exec --json` session, disables web search, memory and subagents, and requests the explicit model and optional effort/tier.
- Claude Code: provide `ANTHROPIC_API_KEY` for an authorized API run. The runner uses print, bare/restricted mode with explicitly added disposable skill folders, no session persistence, stream-json, a limited tool list and no broad permission bypass. It limits agentic turns. Optional `maxBudgetUsd` passes the provider's client-side estimated per-trial cap, not a guaranteed charge ceiling.
- JSONL: a trusted local wrapper can adapt another model/provider/harness. See the contract below. The optional `SKILLTREE_BENCH_API_KEY` environment value is passed only to that wrapper during a live run; never put keys in config or arguments.

```sh
node bench/model-aware.mjs --config /path/to/config.json --live --max-calls 4 --out /path/to/new-report.json
```

The `--max-calls` count must cover the **full** paired plan, or the CLI refuses execution. Increase it only for an intentionally larger run. It is a bound on harness subprocess invocations, not a hard spending limit or API request count: one agent trial can make multiple model requests. Set conservative repeats, timeout, and provider-side spend limits on the disposable API account. Failing/unavailable trials are not silently retried or filled with another model.

The output file must not already exist. If omitted, the sanitized report goes to stdout. Each run uses a temporary workspace, a fresh provider profile, and the same synthetic skill knowledge in both conditions. It never points at your real repositories or personal skill collection. Explicit host flags depend on provider versions; unsupported clients fail with a recorded error, not a relaxed sandbox. A temporary home and host flags are not a hardened OS sandbox; use an isolated machine, especially for external JSONL wrappers. On Windows the timeout cannot guarantee termination of child grandchildren. Providers may independently retain API telemetry according to their policies.

Provider references: [Codex non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode), [OpenAI's systematic skill eval guide](https://developers.openai.com/blog/eval-skills), [Claude CLI reference](https://code.claude.com/docs/en/cli-reference), [Claude usage tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking).

## What is compared?

The experiment uses identical task wording and the same fictional skill bodies in both arms. No third-party skill text or private data is imported.

- **Native:** All synthetic specialists are exposed through the provider's ordinary skills discovery, without SkillTree. It receives a concise relevance/abstention instruction.
- **Routed:** Those same specialists live outside native discovery. Only the SkillTree adapter is exposed; the provider receives a short instruction to consult it for a suitable task and read selected originals. The runner uses this checkout's existing `search --cached --json --compact` CLI, so it can run independently of new installer/adapter changes.

This tests the whole skill-discovery strategy, including its instructions and extra lookups, not just the ranker's recall. It cannot establish whether one model is generally better than another.

Six targeted fictional tasks exercise deterministic policy decisions (retry schedule, SQL rollout, event deduplication, visibility, incident triage, proportional allocation), and two unrelated controls test ordinary code/logic tasks. Their outcome graders validate the actual JSON result against per-component expected behavior and required keys; they do not accept a returned skill name as success. Results are interpreted as data only: no model-produced code is executed, no real database, deployments or account access are involved. This is a deliberately small synthetic policy/workflow panel, not a full software-engineering leaderboard. It does not test full native T3 Code UI parity, physical files edited by a model, or real-user task success.

The seed and corpus size are fixed in the report. Each task/repeat/profile has an adjacent native/routed pair. Tasks and model profile order are shuffled deterministically while the first arm alternates across repeats; with even repeats, each task is equally often run native-first/routed-first. Model sessions are fresh, but provider-side prompt cache may persist. Do not interpret a fresh local profile as a guarantee of a cold remote cache.

## Reading a report

Per trial, the report stores only profile/task/repeat/condition identifiers, outcome check booleans, a fixed error class, elapsed wall time, normalized usage/cost, and limited observed-tool activity counts. It does not store raw prompt, answer, provider logs, tool arguments, shell output or credentials. For confidentiality use only fictional fixtures; provider services still receive the synthetic prompts. Native/CLI traces are parsed in memory, not persisted by this runner, and temporary workspace is removed after each trial. Local system caches or external providers/wrappers may retain data independently.

- **Success:** Strictly all expected values with exactly the requested JSON keys. Wrong answers, terminal errors, timeouts, malformed events, explicitly mismatched reported models and unavailable attempts are counted as unsuccessful. Partial checks are retained as booleans.
- **Selection/abstention:** Tool calls selecting/reading known synthetic skill files provide observable evidence only. A router lookup is distinct from specialist selection. The controls' abstention rate means no observed specialist selection among trials with observable activity, not proof of no hidden context use. Missing traces remain null rather than being scored as abstention.
- **Usage:** Codex's cached input is a subset of input; reasoning is a subset of output. Claude's separate uncached/read/write input counters are combined once. If a necessary count is absent/invalid, the relevant total is null, not zero. Unknown cost, cache breakdown, or reasoning details are not invented. Terminal totals are used once, not sums of overlapping assistant event counters.
- **Cost:** Optional estimates require explicit user-supplied exact-model rates for input, output, cache-read, and cache-write in USD per million tokens, plus a public HTTPS source and YYYY-MM-DD verification date. Set `rates.model` equal to the profile model. Verify current provider pricing, cache TTL, service tier, and actual billing rules yourself before exercising this option. No rates are bundled; no live price lookup or invoice is implied. Cost formula counts cache reads/writes once, uses output total including reasoning, and omits other fees/discounts. A reported model mismatch or unavailable required usage means no estimate. If the host does not report model identity, estimates are explicitly based on the requested profile model, not confirmation of actual billing. Claude's client-side cost fields are not treated as billing truth.
- **Model identity:** Requested model, effort, tier, host version and reported identity agreement are kept separately. A CLI may not report resolved model/effort/tier, and an exact identifier may still resolve to a provider alias internally. Reported different model IDs are flagged as model-mismatch; no provider is silently substituted. Pin exact supported IDs and verify external provider metrics if you require stronger identity evidence.
- **Pairs:** For each model/harness/effort profile, compare routed minus native on matching task/repeat IDs. Wins/losses/ties use task success. Intervals are deterministic 2,000-draw paired task-cluster bootstraps; repeats for a given task stay together. Incomplete or invalid pairs are rejected rather than silently dropped. Metrics with incomplete usage compare only complete pairs and report coverage, while each arm's total is null if any row lacks data. Failures count toward task success and time; observed usage from failed terminal events remains counted. Missing data is not zero. Small synthetic samples cannot establish statistical superiority; bootstrap ranges are descriptive, not calibrated on external real-world tasks.

## Portable JSONL provider contract

For a custom local wrapper, set `host: "jsonl"`, an absolute executable `bin`, optional argv array `args`, a wrapper `version` string, and exact `model`/optional effort. The runner invokes the executable without a shell in the disposable working directory, with a minimal environment. In stdin it writes one JSON line with:

```json
{"schema":1,"type":"trial","task":"retry-schedule","condition":"routed","model":"YOUR_PINNED_MODEL","effort":null,"cwd":"<disposable workspace>","guidance":"<condition guidance>","prompt":"<synthetic task>","router":"<local CLI path or null>"}
```

The wrapper runs the requested provider/harness with the received working directory and guidance. Discover .agents/skills normally; in the routed arm the only visible native skill is the router, which can invoke the provided local CLI. It must not use fixture answers, hidden skill bodies from the other arm, external project data, the condition as answer evidence, or substitute models. Other event lines are allowed, but stdout must be JSONL and exactly one terminal result must include:

```json
{"schema":1,"type":"result","ok":true,"model":"YOUR_PINNED_MODEL","result":{"total":13,"even":false},"usage":{"input":null,"output":null,"cached":null,"cacheWrite":null,"reasoning":null},"observations":{"routerInvoked":false,"selectedSkills":[]}}
```

Here input is **total** input including cached read/write, output is **total** output including reasoning. Optional unknown usage fields should be null, not guessed. Result may be a JSON object or a string containing JSON. The wrapper's success flag indicates provider execution status only; the independent grader decides outcome success. Observations describe attempted specialist reads/activations, not hidden model intent; omit observations if unavailable. Never put raw secrets in arguments/output.

A declared `synthetic: true` profile can exercise the contract with a trusted fake local provider via `--simulate --max-calls N`; it is labeled synthetic, never reports live model evidence, and receives no API key from the runner. The built-in automated tests use this mode, not a real model or network request.

## Local validation

```sh
npm test
node bench/verify.mjs
node scripts/package-test.mjs
```

The model-aware tests exercise the independent grader, deterministic balanced plans, actual isolated SkillTree search via a synthetic generic subprocess, timeout/output bounds, usage normalization, model mismatch, redacted reports, incomplete pair rejection, and paid-run gating. No paid model benchmark runs automatically in CI.
