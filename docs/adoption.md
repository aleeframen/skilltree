# Fresh CLI evaluation · local v0.6.0 pre-release build

We wrote 24 targeted prompts and 12 unrelated controls separately from the earlier panels and fixed their accepted names before running the CLI. We used the [Agentic Awesome Skills](https://github.com/sickn33/agentic-awesome-skills) snapshot from [the discovery study](evaluation.md#benchmark-collection) and verified all 3,727 names and descriptions. This is an internal evaluation. An independent third party has not audited it.

| Outcome | Count | Rate |
| --- | ---: | ---: |
| First suggestion accepted | 16/24 | 66.7% |
| Accepted in first three | 17/24 | 70.8% |
| Unrelated prompt received a suggestion | 2/12 | 16.7% |

For example, the Docker Compose request matched at rank one. The Kubernetes hardening request missed its accepted targets. The earlier and current panels have different questions. Comparing the percentages alone cannot establish a change in quality.

The [per-request data](../bench/data/adoption.json) uses rank zero for no accepted match. The compact JSON response averaged 45.3 o200k_base tokens including its newline. That count depends on absolute path lengths. It excludes agent instructions, the command, skill reads and model output. The 89.4% discovery figure came from a different v0.4.0 experiment.

## Reproduce

Use a project with only the original collection, no custom routing rules and no project technology markers. The [runner](../bench/adoption.mjs) starts a new local CLI process for each query using the existing index, adaptive ranking and the default three results. It does not contact a model. The run used Windows and Node 26.15.1. See [vocabulary setup](evaluation.md).

```sh
node skilltree.mjs --project PROJECT scan
node bench/verify.mjs --index PROJECT/.skilltree/index.sqlite
node bench/adoption.mjs PROJECT VOCAB
```

The runner fails if an accepted target is missing. Use the saved records for arithmetic checks when you do not have the original collection.
