# Local evaluation

Windows · Node v24.24.0 · SQLite · [Full machine-readable run](../bench/windows.json)

The collection contained 3,758 top-level directories and 3,766 SKILL.md leaves. Of these, 39 were skipped by the invocation and router exclusions, leaving 3,727 candidates. No duplicate names or parser warnings were reported. Of the indexed skills, 294 (7.9%) remained Uncategorized. All 26 selected category checks included the expected label. This is a small label-recall check and does not establish accuracy across the entire collection.

## Did selection improve?

Each cell shows a count out of the column total. Higher is better for hits, lower for unwanted suggestions. A hit means at least one accepted skill appeared in the first three suggestions.

| Method | Development hits / 26 | Unwanted / 10 | Validation hits / 15 | Unwanted / 12 |
| --- | ---: | ---: | ---: | ---: |
| Name overlap | 13 | 6 | 8 | 10 |
| Keyword | 24 | 1 | 13 | 4 |
| Concept expansion | 24 | 1 | 13 | 4 |
| Hybrid | 24 | 1 | 13 | 4 |
| Strict hybrid | 23 | 0 | 11 | 0 |

Hybrid placed an accepted skill first on 11 of 15 validation tasks, versus 7 for name overlap and 10 for keyword matching. The default router improved on the simple baseline. Its top-three count tied keyword search. No comparison with a native agent or another open-source router was run.

The initial hybrid rule produced four unwanted suggestions on the ten development controls. Requiring stronger evidence reduced that to one. The validation panel was kept separate until after this change. Strict mode was developed **after reviewing validation errors**, so its numbers are exploratory. Do not treat strict results as unseen-test performance. Neither configuration met both the 95% top-three and 5% unwanted-suggestion goals on validation.

Two examples of failure illustrate the limits. A vague request for feature ideation did not surface the expected brainstorming skill. A Roblox collision question retrieved other game skills. Users can invoke a known skill directly by name or define aliases. Exact-name checks for brainstorming and loki-mode succeeded.

## Speed

Hybrid p95 for an already built router was 0.951 ms on the development panel and 2.569 ms on validation. At 10,000 entries the smaller scale panel recorded 6.472 ms with 6,273 synthetic distractors. These times exclude scanning, process startup and host work.

Five sequential Windows CLI launches per condition searched for `roblox datastore` on the existing index. The median was 4,646 ms with automatic file checks (4,342 / 4,646 / 11,079 / 7,573 / 3,838 ms) and 561 ms with `--cached` (490 / 768 / 561 / 564 / 452 ms). System load and filesystem speed affect both. Cached searches skip policy refresh. Scan before using them after changes.

## Scope

Both generated adapter commands ran against disposable projects. Live Codex and Claude Code sessions, token consumption, agent answer quality, and non-Windows hosts remain unverified. The collection is external and can change. Re-running with different metadata will give different results. See [host checks](../bench/HOSTS.md) for the separate end-to-end experiment.
