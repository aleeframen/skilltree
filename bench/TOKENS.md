# Measuring routing overhead

For the measured v0.4.0 result, see the [counted discovery benchmark](../docs/evaluation.md). Run `node bench/verify.mjs` to replay its arithmetic. The older `tokens` command below is a separate exploratory estimate.

Three measurements answer different questions. A rendered skill list measures discovery overhead. A tokenizer counts the prepared text. A client usage log reports what the service actually processed across model calls. Only the last can establish end-to-end consumption. Keep logs and profiles private.

## Isolated local Codex profile

In a trusted project with the SkillTree checkout, run init once, then install the project adapter. The following PowerShell commands create a **new** Codex home below the ignored state directory. Use a fresh destination each time. Profile generation records paths for the current index with native discovery turned off for those paths only. It never edits your normal Codex configuration. The project's router reads this skill collection directly. Register only trusted skills intended for routing. Keep unrelated or disallowed collections out of the index.

```powershell
node skilltree.mjs install codex
node skilltree.mjs profile .skilltree/codex-isolated
$oldHome = $env:CODEX_HOME
try {
    $env:CODEX_HOME = (Resolve-Path .skilltree/codex-isolated).Path
    codex debug prompt-input "Choose a skill for Roblox data storage" > .skilltree/only.json
} finally {
    $env:CODEX_HOME = $oldHome
}
```

This requires a local Codex CLI supporting debug prompt-input. A new home has its own settings and may need sign-in for live calls. Do not copy credentials. A profile is a snapshot. Newly indexed paths may appear natively until you generate another one. Manual-only files, bundled skills and skills outside the index may still be visible. For Claude Code, place trusted collections outside native skill folders and install only the router in a disposable project or separate user profile. No Claude settings are rewritten.

## Offline estimates

Run `node skilltree.mjs tokens --cached` to estimate the average command and shortlist size. The hypothetical full list is uncapped. Never use it as a native baseline. For rendered inputs, collect three local Codex debug exports using the same executable, prompt and settings.

1. Native uses the normal collection in a clean project without an adapter.
2. Only uses the isolated home in the test project with the adapter.
3. Both uses the normal collection and the adapter in that same test project.

```powershell
node skilltree.mjs tokens --cached .skilltree/native.json .skilltree/only.json .skilltree/both.json
```

The command extracts only skill sections. It models one adapter invocation, a sanitized benchmark query and one compact shortlist. It omits common user and system text, tool protocol, selected specialist body and model-generated answers. The actual agent can summarize a request differently, invoke multiple times or skip routing. By default token estimates use UTF-8 byte length divided by four. Names, paths and non-English text can produce large errors. If js-tiktoken is locally installed, the tool counts offline with o200k_base instead. Neither method measures charged tokens. No tokenizer downloads happen in SkillTree.

## Actual reported usage

Use the same model, prompt, source collection and task fixtures in fresh sessions. For Codex, save one `codex exec --json` event stream per trial. For Claude Code, save one `claude -p --output-format json` result per trial. Verify that the adapter ran in the routed condition and that both answers solve the task. These live commands contact the provider and can use quota. Only the comparison below runs offline.

```powershell
node skilltree.mjs compare codex .skilltree/native.jsonl .skilltree/routed.jsonl
node skilltree.mjs compare claude .skilltree/native.json .skilltree/routed.json
```

Codex input includes the cached subset. Claude input adds cache reads and creation once. The comparison sums reported input and output, not prices. Pair logs manually by model, task and repeat. Error and missing completion events are rejected.

For many tasks, supply normalized JSON Lines with one record per turn and input inclusive of cached tokens. Example synthetic records follow.

```json
{"host":"codex","model":"example","task":"a","repeat":1,"condition":"native","input":90,"output":10}
{"host":"codex","model":"example","task":"a","repeat":1,"condition":"routed","input":60,"output":10}
```

Run `node skilltree.mjs usage .skilltree/trials.jsonl`. Unpaired trials are rejected. Compare each host separately and retain all turns from each condition.
