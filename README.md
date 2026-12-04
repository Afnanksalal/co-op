# Co-Op

Co-Op is local-first business management software for company planning, research, files, customer work, and operational decisions. The installed desktop app owns the business workspace. The cloud backend owns account identity and license entitlement.

The product is designed for business owners, not developers. Daily work should feel like using private business software, while technical choices such as model providers, local storage, review gates, and license validation stay behind clear setup screens and documentation.

## Product Boundary

```mermaid
flowchart LR
  Owner["Business owner"]
  Web["Web account<br/>login, license, download"]
  Cloud["Cloud license API<br/>identity, entitlement, heartbeat"]
  Desktop["Installed desktop app<br/>company work, files, plans, research"]
  Local["Local data<br/>state, files, memory, secrets"]
  Provider["Customer-selected AI<br/>Ollama or BYOK endpoint"]
  Optional["Customer-selected services<br/>web research, email"]

  Owner --> Web
  Web --> Cloud
  Owner --> Desktop
  Desktop -->|"activate and heartbeat only"| Cloud
  Desktop --> Local
  Desktop --> Provider
  Desktop --> Optional
```

Cloud services are intentionally narrow. Customer prompts, outputs, company files, provider keys, outreach content, and local run history stay on the installed machine unless the customer explicitly routes work to a configured external provider.

## What Is Included

- Public web site, login, account center, download page, legal pages, and admin license console.
- Supabase cloud license control plane (`supabase/functions/licenses/` + `supabase/migrations/0001_licenses.sql` + RLS) for license generation, soft revocation (customer & admin), activation, heartbeat, deactivation, Ed25519 entitlement signing, and health checks — zero external server or Docker container required.
- Tauri desktop app (Co-Op V2 Agentic OS) featuring:
  - **Command Palette (`⌘K` / `Ctrl+K`)** for instant navigation and quick actions across every workspace surface.
  - **Slide-over Copilot Drawer (`⌘J` / `Ctrl+J`)** for context-aware assistant access from any screen without leaving your current task.
  - **Ops & Approvals** backed by local SQLite (`ops.db`) and `agent_runtime/`: staged Morning Approval Queue, immutable execution receipts, **Action Connectors** (Slack, Discord, n8n, MCP HTTP, webhooks via approval-gated `trigger_webhook`), monthly cloud spend caps & token ledger, Company Brain decision traces, and scheduled background heartbeats with a dead-letter queue (DLQ).
  - **Interactive visualizations & Local Vault Sync**: 2D Spatial Knowledge Graph canvas (`viz/knowledge-canvas.tsx`) with one-click **Local Folder / Obsidian Vault Sync**, plus donut charts, funnel bars, and sparklines.
  - **Core owner workspaces**: onboarding, Today, Ops & Approvals, Ask, unified Company workspace (profile, files, memory, research), Customers, Money (calculators, pitch review, ownership, investors, watchlist), and account Settings/License.
- Simplified desktop navigation built around owner jobs: Today, Ops & Approvals, Ask, Company, Customers, and Money. Profile, files, memory, and research live together under Company; Settings and License live in the account menu.
- Advisor chat with streaming tokens, cancel support, and live owner-facing progress feedback for context loading, file checks, memory lookup, source search, review, and local save steps. The UI shows workflow state, not hidden chain-of-thought.
- Local-first model routing through Ollama or an OpenAI-compatible bring-your-own-key endpoint, protected by a configurable monthly cloud spend circuit-breaker (warning threshold + 100% hard stop; local Ollama always runs at \$0).
- Optional local Firecrawl configuration for source-backed market, competitor, legal, customer, pricing, investor, and risk research (core chat, plans, files, and ops work without Firecrawl), plus optional Resend or SendGrid email sending.
- Multi-query competitor research that uses company, offering, buyer, and region context before summarizing source-backed direct competitors, indirect alternatives, and non-competitors.
- Runtime guardrails for business-topic scope, source-backed outside facts, prompt-injection resistance, secret protection, no code execution, and output checks.
- Documentation for architecture, licensing, orchestration, operations, data boundaries, positioning, audits, and contribution rules.

## What Is Not Included

- A hosted business dashboard for customer workflow execution.
- A mobile wrapper.
- A hosted document or chat service.
- A separate mandatory vector service.
- Any cloud path that stores raw license keys, activation tokens, provider keys, prompts, files, or customer outputs.

Those areas should not be reintroduced without a recorded product decision.

## Repository Layout

```text
supabase/             Supabase Postgres migrations and Deno Edge Functions license control plane
frontend/             Next.js web app and Tauri desktop UI
frontend/src-tauri/   Rust runtime for local activation, storage, ops.db, providers, and workflows
docs/                 Architecture, operations, licensing, data, and product references
AGENTS.md             Operating contract for humans and coding agents
```

Important implementation anchors:

- `supabase/functions/licenses/` contains the Deno Edge Function for activation, heartbeat, deactivation, self-service, soft revocation, Ed25519 entitlement signing, and admin license flows.
- `supabase/migrations/0001_licenses.sql` is the cloud license schema and RLS source of truth.
- `frontend/src/app/` contains public web routes, account routes, admin routes, legal pages, and the desktop route.
- `frontend/src/components/desktop/` contains the installed desktop UI modules, including `command-palette.tsx` (`⌘K`), `copilot-drawer.tsx` (`⌘J`), `panels/operations.tsx`, and `viz/knowledge-canvas.tsx`.
- `frontend/src/components/desktop/navigation.ts`, `desktop-header.tsx`, and `desktop-sidebar.tsx` define the simplified owner-facing shell.
- `frontend/src/lib/desktop/runtime/` contains the typed client boundary between React and Tauri.
- `frontend/src-tauri/src/` contains local runtime modules for licensing, settings, workspace, chat, files (`knowledge_store/`), operational ledger & approvals (`ops_store/`), autonomous planner/executor/scheduler (`agent_runtime/`), research, outreach, tools, providers, storage, validation, security, and secrets.

## Hosted Web And Desktop Separation

The hosted web application is for marketing, authentication, account management, download, and admin licensing. It must not expose the installed desktop app as a hosted production product.

Production web builds block `/desktop` and `/local` routes. Desktop builds set the Tauri export environment so the installed app can render the local shell from the bundled static files.

## Prerequisites

- Node.js 20 or newer.
- npm 10 or newer.
- Rust stable.
- Deno (for local checks and tests on `supabase/functions/licenses/`).
- Supabase CLI (for pushing migrations and deploying Edge Functions).
- Tauri system prerequisites for the target operating system.
- Supabase project for cloud authentication, Postgres license tables, and Edge Functions.

## Cloud License Control Plane Setup (Supabase)

```bash
# 1. Push the licenses schema & RLS migration
supabase db push

# 2. Set Edge Function secrets
supabase secrets set \
  LICENSE_KEY_PEPPER="<64-char-random-hex>" \
  CORS_ORIGINS="https://your-domain.com" \
  LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM="$(cat ed25519-private.pem)"

# 3. Deploy the licenses Edge Function
supabase functions deploy licenses
```

Required Supabase Edge Function secrets:

| Secret | Purpose |
| --- | --- |
| `LICENSE_KEY_PEPPER` | Strong server secret (32+ chars) used for keyed license and activation-token HMAC-SHA256 hashes. |
| `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` | PKCS#8 Ed25519 private key PEM used to sign desktop entitlement payloads. |
| `CORS_ORIGINS` | Comma-separated trusted web origins in production. |
| `LICENSE_OFFLINE_GRACE_DAYS` | Optional desktop offline grace window (defaults to 7 days). |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase into Edge Functions.

## Frontend And Desktop Setup

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Required frontend variables:

| Variable                        | Purpose                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Supabase project URL for browser auth and default Edge Function base (`.../functions/v1`).          |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase browser anon key.                                                                          |
| `NEXT_PUBLIC_API_URL`           | Optional explicit override for the license Edge Function base URL (`https://<ref>.supabase.co/functions/v1`). |
| `NEXT_PUBLIC_APP_URL`           | Public web app URL.                                                                                 |
| `COOP_CLOUD_URL`                | Optional desktop build override for the pinned cloud origin.                                        |

Desktop development:

```bash
cd frontend
npm run tauri:dev
```

Desktop release build:

```bash
cd frontend
npm run build:tauri
npm run tauri:build
```

Release installers are written under `frontend/src-tauri/target/release/bundle/`.

## Verification

Run the narrow checks while iterating. Before shipping product changes, run the full suite:

```bash
deno check supabase/functions/licenses/index.ts
deno test supabase/functions/licenses/crypto.test.ts

cd frontend
npm test
npm run typecheck
npm run build
npm run build:tauri
npm audit --audit-level=low
npm run audit:rust

cd src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

When a desktop installer is expected, also run:

```bash
cd frontend
npm run tauri:build
```

## Security Principles

- Never log raw license keys, activation tokens, provider keys, prompts, files, or customer outputs.
- Store backend license keys and activation tokens only as keyed hashes.
- Store desktop activation tokens and provider keys in OS credential storage.
- Keep business workflows local to the installed app.
- Require explicit customer configuration before routing work to an external AI, research, email, or integration provider.
- Reject executable code requests and do not expose shell execution from the desktop runtime.
- Require web sources for outside-fact business work and fail closed when sources are unavailable.
- Keep production CORS restricted to known origins.
- Keep `/desktop` and `/local` unavailable in hosted production web builds.

Report security issues privately to `contact@co-op.software`.

## Documentation

- `AGENTS.md` - repository operating contract.
- `docs/ARCHITECTURE.md` - cloud, web, desktop, and local runtime architecture.
- `docs/LICENSING.md` - license lifecycle, activation, heartbeat, revocation, and backfill.
- `docs/AGENT_ORCHESTRATION.md` - local advisor/workflow harness and review policy.
- `docs/DATA_PLANE.md` - local storage, file memory, and optional self-host direction.
- `docs/OPERATIONS.md` - development, deployment, release, cleanup, and incident response.
- `docs/PRODUCT_POSITIONING.md` - owner-facing language, market position, onboarding, and UX bar.
- `docs/CODEBASE_AUDIT.md` - modularity and maintainability audit.
- `docs/FEATURE_RESTORATION_AUDIT.md` - restored feature families and production hardening status.

## License

MIT
