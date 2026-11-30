---
name: Secrets in managed workflows
description: Secret visibility differs between standalone shell commands and artifact workflows.
---

Secrets requested through the Replit secret flow were available to the managed API workflow but absent from a standalone ShellExec process.

**Why:** A one-off database setup command could not read a newly supplied secret, while the same secret was present in the artifact workflow environment.

**How to apply:** For one-time secret-backed initialization, do not print or expose the secret. Use a tightly guarded development-only workflow bootstrap, then remove the temporary code and secret and verify the service is healthy.
