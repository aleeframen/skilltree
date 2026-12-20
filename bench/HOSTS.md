# Local host evaluation before public release

Use disposable projects, a trusted skill collection and isolated host profiles. Do not move, disable or publish a working personal library. Record the host version and model. Keep ordinary permissions in place. Live model runs may incur usage charges or send prompts to the provider.

1. Run `node --test`. Initialize a temporary project against a separate collection outside native skill directories. Install both project adapters using the README commands.
2. Start each local client in the project. Confirm the router appears in its picker. Try the explicit command from the README with one exact skill name. Verify the host reads that file and resolves a safe relative reference. Repeat with a natural task in a fresh session and record whether the router is invoked implicitly.
3. Prepare equivalent project copies for no extra skills, all native skills, a manually curated set and router-only. Include an existing third-party router in a separate profile only if it supports that host and its source and permissions have been reviewed. Keep the task files, model, reasoning settings and tools identical. Confirm which skills are actually visible before testing.
4. Pre-register fresh tasks and accepted outputs before running. Include a bug fix with executable tests, a UI constraint, a multi-step task, ambiguous questions, a changed skill and unrelated requests. Randomize condition order. Use a fresh session for each trial and repeat at least three times. Keep prompts free of credentials and private data.
5. Log one row per trial using the header below. Leave unavailable measurements blank. Score task correctness using the same tests or a blinded rubric. Record abstentions separately from irrelevant use. Compare paired success rates, median and p95 elapsed time, input tokens, and skill-selection accuracy per host. Keep context overhead distinct from total billed tokens.

```csv
host,version,model,condition,task,repeat,invoked,selected_skill,accepted,task_passed,input_tokens,elapsed_ms,notes
```

Remove test adapters with `restore both`. Review aggregate metrics for private paths or content before sharing. Do not claim an improvement in model quality, speed or cost from retrieval metrics alone.
