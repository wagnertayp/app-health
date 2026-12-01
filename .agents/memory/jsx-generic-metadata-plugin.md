---
name: JSX generics break the dev metadata plugin
description: Explicit generic type arguments on JSX elements fail in the healthfy-admin dev server.
---
Do not write explicit generic arguments on JSX elements (e.g. `<Segmented<Filter> ...>`) in healthfy-admin.

**Why:** the dev-time metadata babel plugin injects attributes right after the tag name, producing a syntax error ("Unexpected token") in Vite even though `tsc` and `vite build` pass.

**How to apply:** let the generic be inferred, typing the callback parameter instead (`onChange={(v: Filter) => ...}`).
