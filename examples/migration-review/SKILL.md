---
name: migration-review
description: Review a database migration for compatibility, rollback and changes to existing rows.
---

Read the proposed migration and the current schema. Identify old application queries that could fail during the rollout. Check what happens to existing rows, whether the change locks large tables and what a rollback would preserve. List findings by severity with a verification step for each. Leave execution to the operator.
