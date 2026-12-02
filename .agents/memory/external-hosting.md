---
name: External hosting destinations
description: Hosting and data destinations explicitly chosen for moving OCTO beyond the Replit runtime.
---

For the Heroku deployment, the user chose Neon PostgreSQL ("vamos usar uma neon, vou conectar a string") and Google Cloud Storage for files. Keep Neon and the bucket private; configure their credentials in the target platform's secrets, not through the chat.

**Why:** The user selected these providers for Heroku, but did not ask to copy the current preview database or its object files. An external deployment must not be described as a data migration.

**How to apply:** Build hosting support for Neon and GCS while leaving the current preview and its data unchanged. Before importing existing records or moving file bytes, make the transfer plan explicit and verify a restorable copy.
