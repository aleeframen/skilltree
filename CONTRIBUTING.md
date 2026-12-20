# Contributing to SkillTree

Run `node --test` with Node.js 24 or newer. Tests create temporary catalogs and use disposable agent homes.

For a routing change, include a minimal example of a task that should match and a nearby task that should return nothing. Add a regression test under `test/`. Keep evaluation prompts separate from ranking logic.

For a performance comparison, use the same collection, runtime and machine on both sides. Report index construction and query timing separately. See the [benchmark guide](bench/README.md).

Use synthetic fixtures in bug reports. Exclude local skill libraries, absolute paths, agent logs, generated adapters, credentials and SQLite files. Review the staged diff before opening a pull request.
