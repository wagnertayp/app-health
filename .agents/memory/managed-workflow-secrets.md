---
name: Secrets in managed workflows
description: Secret visibility differs between standalone shell commands and artifact workflows.
---

Secrets requested through the Replit secret flow can be available to managed API workflows but absent from standalone shell processes. They have also become available in later standalone calls, so absence is not a permanent rule.

**Why:** A one-off database setup command could not read a newly supplied secret, while the same secret was present in the artifact workflow environment.

**How to apply:** Check presence only (a boolean), never print the value. Prefer an ordinary runtime script when the secret is available. If not, use a tightly guarded development-only workflow bootstrap, remove the temporary code, and verify service health. Never extract a workflow's process environment to obtain a secret.
