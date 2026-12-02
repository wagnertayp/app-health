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

- Internal routes require authenticated, active accounts with a valid application role. Existing legacy administrator accounts keep their `ADMIN_EMAILS` bootstrap authorization only while their database role is unset; an explicitly assigned role always wins. New users and administrators are created only by an authenticated administrator through Usuários. Preserve the existing local email/password mode; Replit OIDC remains available when configured. Authentication alone never grants administrative access.
- User roles are Administrador (`admin`), Colaborador (`collaborator`) and Estagiário (`intern`). The user approved both staff roles creating/editing operational CRM, customers, projects, Agenda/meetings and consumed hours, without deletion, financial data, hour-credit/limit management, users, settings or agent/provider controls. Enforce permissions server-side with deny-by-default routing, not only navigation. Financial customer entries/files and aggregate/activity side channels must stay protected. Account disable, role/email changes and password reset invalidate sessions; fresh account state is checked on every request. New/reset passwords require personal replacement before any internal operation. No public signup or password-reset email delivery is implemented.
- Checkout is removed. Old public purchase API URLs return 410 and cannot create requests or leads. Historical purchase requests and leads are retained. No payment provider is connected; never collect card data or fabricate Pix QR codes.
- Invoice amounts and customer information are snapshots. Later product/customer edits must not alter issued documents. Numbers come from a database sequence, not list counts.
- Financial values use BRL; totals round to centavos. Manual transactions and invoices are independent sources and should not duplicate the same revenue.

## Product

- Product catalog supports hours, services and digital goods with HTTPS banner URL, accent color and payment terms. Legacy checkout copy fields remain only for stored-data compatibility, without any purchase controls or public pages.
- The initial reference product is based on the supplied contract: 10 hours at R$200/hour, R$2,000 total, R$1,000 entry and R$1,000 at completion.
- Invoices are non-fiscal billing documents, printable via the browser. Paid status is a manual administrative declaration, not gateway verification.
- CRM, projects, agenda, agent configuration, tracking and hour records are persisted operational records. No external calendar or ad platform is connected.
- Agenda (`/agenda`, with `/multi-agenda` compatibility) has Compromissos, Kanban of the same appointment records and Reuniões online. LiveKit meetings use server-only `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`; public `/reuniao/:token` client invitations bypass the admin shell, not administrative authorization. Invitations are hashed, replaceable, revocable for new entries and valid until 30 minutes after the scheduled end. Joining is allowed from 30 minutes before start until 30 minutes after end. Participant JWTs are room-scoped, non-admin, short-lived; ending/cancelling/deleting closes the provider room. The room limit is 20 participants. No recording is implemented. `test:meetings` isolates its database schema and mocks provider mutations.
- Arena e escritório (`/agentes/arena`): the original full-screen WarpCarousel selector opens FIRST, with the supplied illustrations and dissolve transition. Selecting Lia, Nico or Otto opens the office focused on that agent; "Voltar à arena" restores the selector, and the agent's "Escritório" button opens the shared overview. Preserve this entry order and the original selector. The server checks authorized sources every minute and creates deduplicated internal tasks for upcoming appointments, CRM qualification, overdue invoices and late projects. Polling shows only actual events and tasks. Global pause blocks automated collection and chat writes; individual pauses and source restrictions are enforced server-side. In chat, OpenAI produces a validated, closed action plan: Lia may create appointments (explicit time/responsible, conflict checks), Nico may change lead stages, all may create internal tasks. Mutations and audit events are atomic. No agent can delete records, change finances or send messages. User explicitly authorized operational autonomy. Provider errors are generic. Speech and per-agent settings remain available. `test:office` uses an isolated database schema, not operational records.
- Agentes demonstrativos (Nico's field in the arena): Nico generates persona/instruções/saudação from a prospect form (empresa, segmento, oferta, público, cidade/horário, tom, FAQs, site as text only — never fetched); the admin reviews before saving. Demos answer only from that form data, never panel records, and each conversation stays inside its own demo. The panel simulator never sends to WhatsApp. Each demo gets its own Evolution instance created from the shared Evolution connection, with a per-demo hashed webhook token (`/api/webhooks/demo/:id/:token`). Public connection link `/demo/:token`: token stored only as a hash, expires (never beyond the demo validity), revocable, rate-limited, shows only company name/segment/QR/state. Expired or deleted demos are disabled locally at once and their instance goes into a durable removal queue (`arena_demo_cleanups`) retried every 15 minutes until Evolution confirms deletion; inbound WhatsApp messages stay "pending" until the reply is delivered, so Evolution retries resume instead of losing replies. Tests: `pnpm --filter @workspace/api-server run test:demos` (OpenAI and Evolution mocked).
- Agente Octo is a separate, advisory voice prototype, using direct OpenAI Realtime WebRTC when `OPENAI_API_KEY` is configured on the server. It never reads operational records or performs mutations. Require explicit microphone/processing consent for each session; never simulate a connected voice session without credentials. Transcripts stay in tab memory only. Existing WhatsApp agent configuration remains separate.
- Nico demo creation is a seven-step wizard: company, offer, FAQs/site, generate/review, save, panel test, activate/real Evolution QR. Saving retains the same demo ID. The simulator never sends WhatsApp messages. Each new provisioning gets a fresh instance identity so a pending removal cannot delete a renewed session. Demo test sweeps are scoped to test-owned records.
- Each client's details include private entries categorized as SAC, updates, documents, finance or other, with description, responsible person, status, priority, due date and tags. Entries can contain text alone or up to 10 PDF/raster-image/audio/text attachments, 50 MB each, uploaded directly to App Storage. Keep controls large and accessible.
- Client attachment bytes never go into PostgreSQL. Uploads must match their actual MIME signatures, size, issuing admin and customer. Finalized object generations are pinned; file viewing/downloading requires an authorized session, an existing customer and a live entry attachment reference. Removing a reference or entry revokes its file URL; original objects stay private rather than being destructively purged.

## User preferences

- The user approved the existing local email/password mode. Preserve password verification and the existing administrator's bootstrap allowlist; explicit roles assigned by administrators govern staff and new administrator accounts. Never allow email-only access.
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
