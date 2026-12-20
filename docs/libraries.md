# SkillTree 0.5.0 retrieval tests

## Can the router find a skill from the intended library?

We added six metadata samples from [Anthropic's skills](https://github.com/anthropics/skills/tree/main/skills) and six from [OpenAI's curated skills](https://github.com/openai/skills/tree/main/skills/.curated) to the [3,727-entry Agentic Awesome Skills snapshot](evaluation.md#benchmark-collection). Thanks to all three projects and the individual authors. Only names and descriptions entered the benchmark. No specialist scripts or instructions ran.

| Intended library | Within six entries | Across 3,739 entries, correct source | Across 3,739 entries, name alone |
| --- | ---: | ---: | ---: |
| Anthropic | 6/6 | 4/6 | 5/6 |
| OpenAI | 6/6 | 5/6 | 5/6 |
| Total | 12/12 | 9/12 | 10/12 |

Each cell counts requests with a match in the first three results. The combined index missed `pptx` and `gh-fix-ci`. For `webapp-testing`, it returned the right name from a different source. When the source matters, use `--root`. This small, hand-written set tests routing and source identity. It cannot establish production accuracy.

## How does query style affect retrieval?

We ran [AAS Core searchSkills](https://github.com/sickn33/agentic-awesome-skills/blob/b73b14ee447e54fc4f8d65cd9319157aa8fa3a28/tools/lib/aas-v1/search.js) directly on the same 3,727 names and descriptions used by SkillTree. We measured whether a target appeared among the first 3 or 20 entries. AAS Core literal search returns matches in catalog order. SkillTree ranks its matches. A paginated search can still contain the target on a later page.

| Search | Full tasks, first 3 | Full tasks, first 20 | Controls with results | Short queries, first 3 | Short queries, first 20 |
| --- | ---: | ---: | ---: | ---: | ---: |
| SkillTree adaptive | 134/163 | 138/163 | 3/55 | 12/12 | 12/12 |
| AAS Core any term | 0/163 | 0/163 | 55/55 | 0/12 | 2/12 |
| AAS Core all terms | 0/163 | 0/163 | 0/55 | 10/12 | 10/12 |

**Why zero on the first page?** A common word can match thousands of entries in any-term mode. In this name-sorted catalog, at least one acceptable target qualified for all 163 full requests when tested independently of page order. None appeared on the first page. All-term mode required every word in each full request, excluding every target. Short keyword queries made that mode much more effective.

This is a controlled comparison of two retrieval functions. The catalog was reconstructed with skill names as IDs and AAS Core's own tokenization. Both systems used the same sanitized text. SkillTree assigned categories from names and descriptions. We excluded original tags, triggers, topic indexes, agent reformulation, pagination beyond the first page, tool execution and model calls. The results do not establish a winner for complete agent workflows or measure AAS Core token usage. The full panel is a regression set. The 12 shorter rewrites of the first 12 tasks were added after inspecting the full-query results.

## Reproduction

Use Node 24+, a trusted checkout of the linked AAS Core revision and a SkillTree index of the original AAS snapshot. The AAS Core code revision is separate from the historical collection revision, which is unknown. The [runner](../bench/libraries.mjs) lists the selected sample names and upstream Git blob IDs. It checks the search modules and all three metadata digests before reporting results. Current default branches may differ.

```sh
node bench/libraries.mjs /path/to/aas-only/.skilltree/index.sqlite /path/to/agentic-awesome-skills/tools/lib/aas-v1 /path/to/anthropics/skills /path/to/openai/skills/.curated
```

The command reads the original index in read-only mode and builds temporary sample indexes in memory. It loads JavaScript from the supplied AAS checkout. Review that checkout first. No upstream code or skill bodies are bundled here.

[Saved results](../bench/data/libraries.json) use panel, extras and control order from the runner. A means a hit in positions 1–3, B means 4–20 and a dash means none in the first 20. Y and N indicate whether a control returned any results. Run `node --test` to verify the saved totals without external checkouts.
