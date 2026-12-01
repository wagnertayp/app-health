---
name: AI integration env quirk
description: In this project the provisioned OpenAI integration base URL env var did not hold a URL.
---
After provisioning the OpenAI AI integration (2026-12-01), AI_INTEGRATIONS_OPENAI_BASE_URL held the same non-URL value as the API key; the key itself worked against the standard OpenAI endpoint.
**Why:** passing the bad base URL to fetch made the raw error echo the credential into responses and stored history.
**How to apply:** validate the base URL is http(s) before use and fall back to the standard endpoint; never surface raw fetch/provider error messages to users or persist them.
