# OCTO Admin

Painel em português para a operação da OCTO: clientes, produtos, banco de horas e invoices.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm --filter @workspace/healthfy-admin run dev` — frontend (use its managed workflow for the assigned port/base path)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/healthfy-admin/src/` — React frontend and administrative routes
- `artifacts/api-server/src/routes/` — catalog, invoices, operational records and overview
- `artifacts/api-server/src/lib/healthfy-store.ts` — entity persistence and activity recording
- `lib/db/src/schema/healthfy.ts` — PostgreSQL entity storage
- `lib/api-spec/openapi.yaml` — source of truth for API contracts; regenerate clients after editing

## Architecture decisions

- Administrative routes require authenticated sessions and an email allowlist in `ADMIN_EMAILS`. The preview uses the existing local email/password mode; Replit OIDC remains available when configured. An authenticated account is not automatically an administrator. Keep customer data, financial data and uploads protected in development and production.
- Checkout is removed. Old public purchase API URLs return 410 and cannot create requests or leads. Historical purchase requests and leads are retained. No payment provider is connected; never collect card data or fabricate Pix QR codes.
- Invoice amounts and customer information are snapshots. Later product/customer edits must not alter issued documents. Numbers come from a database sequence, not list counts.
- Financial values use BRL; totals round to centavos. Manual transactions and invoices are independent sources and should not duplicate the same revenue.

## Product

- Product catalog supports hours, services and digital goods with HTTPS banner URL, accent color and payment terms. Legacy checkout copy fields remain only for stored-data compatibility, without any purchase controls or public pages.
- The initial reference product is based on the supplied contract: 10 hours at R$200/hour, R$2,000 total, R$1,000 entry and R$1,000 at completion.
- Invoices are non-fiscal billing documents, printable via the browser. Paid status is a manual administrative declaration, not gateway verification.
- CRM, projects, agenda, agent configuration, tracking and hour records are persisted operational records. No external calendar or ad platform is connected.
- Arena dos agentes (`/agentes/arena`): the Octo family — Lia (secretária virtual: agenda), Nico (pré-vendas/SDR: CRM) and Otto (administrativo: invoices, horas, contratos, projetos) — answer admins through OpenAI (Replit AI Integrations, or `OPENAI_API_KEY` when set). Each request reads that agent's records read-only; agents never create, change or delete data. Every step (pedido, consulta, resposta, erro) is stored as a real action-history event; no simulated activity. Provider errors are shown generically so URLs/keys never leak. The selection studio is full-screen (Esc or "Agentes Octo" leaves; returning from the arena skips the Agentes Octo welcome intro). The 3D card ring is the supplied WarpCarousel (autoplay off) with each agent's illustration painted on its card; clicking the front card dissolves the ring into particles and opens the full agent field (settings, conversation, history). Agent replies can be read aloud (OpenAI speech generated on demand, never stored; per-agent voice and optional auto-read). Per-agent settings — active/paused, response style, voice, which record groups it may read, extra guidance — are stored server-side and can only narrow access, never grant writes.
- Agentes demonstrativos (Nico's field in the arena): Nico generates persona/instruções/saudação from a prospect form (empresa, segmento, oferta, público, cidade/horário, tom, FAQs, site as text only — never fetched); the admin reviews before saving. Demos answer only from that form data, never panel records, and each conversation stays inside its own demo. The panel simulator never sends to WhatsApp. Each demo gets its own Evolution instance created from the shared Evolution connection, with a per-demo hashed webhook token (`/api/webhooks/demo/:id/:token`). Public connection link `/demo/:token`: token stored only as a hash, expires (never beyond the demo validity), revocable, rate-limited, shows only company name/segment/QR/state. Expired or deleted demos are disabled locally at once and their instance goes into a durable removal queue (`arena_demo_cleanups`) retried every 15 minutes until Evolution confirms deletion; inbound WhatsApp messages stay "pending" until the reply is delivered, so Evolution retries resume instead of losing replies. Tests: `pnpm --filter @workspace/api-server run test:demos` (OpenAI and Evolution mocked).
- Agente Octo is a separate, advisory voice prototype, using direct OpenAI Realtime WebRTC when `OPENAI_API_KEY` is configured on the server. It never reads operational records or performs mutations. Require explicit microphone/processing consent for each session; never simulate a connected voice session without credentials. Transcripts stay in tab memory only. Existing WhatsApp agent configuration remains separate.
- Each client's details include private entries categorized as SAC, updates, documents, finance or other, with description, responsible person, status, priority, due date and tags. Entries can contain text alone or up to 10 PDF/raster-image/audio/text attachments, 50 MB each, uploaded directly to App Storage. Keep controls large and accessible.
- Client attachment bytes never go into PostgreSQL. Uploads must match their actual MIME signatures, size, issuing admin and customer. Finalized object generations are pinned; file viewing/downloading requires an authorized session, an existing customer and a live entry attachment reference. Removing a reference or entry revokes its file URL; original objects stay private rather than being destructively purged.

## User preferences

- The user approved the existing local email/password mode. Preserve the administrative allowlist and password verification; never allow email-only access.
- The user explicitly requested removing checkout functionality. Preserve the product catalog, customers, invoices and existing records; do not reintroduce public purchase pages.

- Use the supplied OCTO logo and the name "Agentes Octo" with an octopus icon. Preserve the dark collapsible sidebar, predominantly white content and professional presentation.
- The rebrand is visual: preserve technical package names, environment variables, storage keys, routes and historical customer/document records. Do not invent new legal registration details.
- Use the supplied Stage Grotesk family for interface typography and Arial for descriptions. Avoid subtitles; keep necessary form guidance and operational warnings.
- Clientes should use the supplied interactive glass-folder pattern, with the client's/company's name and uploaded logo highly visible. Folders should float directly over the page without a surrounding panel, with space for their shadows and opening animation; list mode should use larger rows, logos and names. Preserve projects, invoices and customer actions.
- Multi Agenda should remain a light calendar with large day cells, names and photo avatars for every participant, visible labels, and combinable filters.
- Keep Projetos nested inside Clientes, never a standalone top-level sidebar module.
- Do not present fictitious operational data as real or include decorative nonfunctional actions.

## Gotchas

- Generated fetch clients require `dom.iterable` in their TypeScript lib list. Orval query generation is pinned to React Query v5.
- Product banners accept HTTPS URLs only. Client logos use protected App Storage uploads (PNG/JPG/WebP, up to 5 MB); PostgreSQL stores paths/metadata, never image bytes or base64.
- Customer logo upload requests require authorized sessions. Logos are validated against upload ownership, actual MIME, size and raster signatures before being attached; existing clients without logos remain valid.
- Only draft invoices can be deleted; issued invoices should be cancelled to preserve audit history.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
