# SkillTree 0.2.0 evaluation

The benchmark collection came from [Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills). Thanks to its contributors and the original skill authors.

Windows, Node 24.24.0, 3,727 indexed skills. Tests ran against disposable projects and profiles. Original specialist files were left in place.

## What changed

Adaptive category routing, confidence filtering, an optional local embedding model, persistent scan caching, concise adapter results, user-wide installation, isolated Codex profile creation and local token comparison tools. The CLI defaults to adaptive routing. Existing hybrid and keyword modes remain available.

## Context cost

The Codex CLI 0.144.0-alpha.4 debug prompt renderer produced the following skill sections for the same task in separate local setups. Capped listings and the host's changing description format are included. No full prompt logs or private paths are distributed.

| Configuration | Visible entries | Measured skill-section bytes | Estimated tokens with lookup | Change vs native |
| --- | ---: | ---: | ---: | ---: |
| Native discovery alone | 450 | 29,359 | 7,340 | baseline |
| Native discovery plus router | 450 | 29,385 | 7,599 | +3.5% |
| Generated isolated profile | 16 | 5,146 | 1,539 | −79.0% |
| Separate experiment hiding every source skill | 6 | 3,324 | 1,083 | −85.2% |

Use the third row to evaluate the included profile command. It suppresses native discovery of indexed paths in a new Codex home. Other eligible host entries can remain. The fourth row also suppressed entries skipped by indexing and is not the shipped default. Adding the adapter without isolation does not shrink the normal listing.

Each routed estimate adds 157 tokens of adapter text and a mean of 95 tokens of command and compact results over 218 tasks. We divided UTF-8 bytes by four and rounded up. Paths, punctuation and identifiers may tokenize differently. These are estimates of discovery overhead for one invocation. They exclude the rest of the conversation, specialist instructions, responses and additional model calls. Neither model usage nor monetary savings was measured. Provider endpoints and tokenizer downloads were unavailable, and Claude Code was not installed. [Generated profile data](../bench/context-generated.json) · [All-hidden data](../bench/context-v2.json) · [Reproduction and usage logs](../bench/TOKENS.md)

## Selection quality

The expanded panel consists of 163 positive tasks and 55 unrelated controls. It was written separately from the ranking implementation. Two runs gave the same accuracy figures. A hit means that an accepted skill name was returned. This does not measure whether the agent completed the underlying task.

| Method | Top 1 | Top 3 | Unwanted suggestions | Warm p95 |
| --- | ---: | ---: | ---: | ---: |
| Name overlap | 36.8% | 50.3% | 87.3% | 3.02 ms |
| Keyword | 76.7% | 92.6% | 27.3% | 2.91 ms |
| Local synonyms | 73.0% | 91.4% | 27.3% | 3.35 ms |
| Hybrid | 75.5% | 92.6% | 27.3% | 3.86 ms |
| Strict hybrid | 69.3% | 74.8% | 1.8% | 4.17 ms |
| Adaptive | 71.2% | 82.2% | 5.5% | 6.02 ms |
| Local vector | 68.7% | 85.3% | 85.5% | 18.29 ms |

Adaptive returned a correct top-three candidate for 134 tasks and suggested a skill on 3 unrelated controls. Hybrid found 151 and suggested a skill on 15 controls. Use keyword or hybrid when you explicitly want a skill. Strict hybrid is appropriate if unwanted suggestions are especially costly. The vector model needs better discrimination before automatic use. No method met both 95% retrieval and 5% false-positive targets.

Adaptive p95 reached 19.51 ms in the 10,000-entry scale test with 6,273 synthetic entries. These timings omit startup and scanning. Across five fresh CLI launches after a scan, automatic cache hits took 573, 556, 628, 701 and 574 ms (median 574 ms). Earlier v0.1 measurements were 4,646 ms with a scan and 561 ms with manual caching. The persistent cache avoids repeated directory walks within 30 seconds. It does not keep the in-memory ranker alive between commands. This is a historical comparison, not a controlled speedup claim.

[Detailed results](../bench/windows-v2.json) · [Methodology](../bench/README.md)

## Verification boundaries

The test suite covers global setup in a temporary home, adapter installation and removal, eligibility checks, ranking, vectors, cache refresh and log comparison. This Windows host disallowed creating a test symlink, so that subcheck did not run. Live response quality, actual provider token use, non-Windows hosts and third-party routers remain unverified.
