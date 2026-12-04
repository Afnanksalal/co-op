# Architecture

Co-Op is split into a hosted account and license service plus an installed desktop workspace. The hosted service proves entitlement. The installed app does the business work.

## System Overview

```mermaid
flowchart LR
  Owner["Business owner"]
  Browser["Hosted web app<br/>site, auth, account, admin"]
  Supabase["Supabase Auth<br/>cloud users and sessions"]
  API["Supabase Edge Function<br/>licenses (Deno + Ed25519)"]
  DB["Supabase Postgres<br/>license tables + RLS"]
  Desktop["Tauri desktop app<br/>local Agentic OS workspace"]
  AppData["Local app data<br/>state.json, knowledge.sqlite3, ops.db"]
  Keychain["OS credential store<br/>activation token and provider keys"]
  AI["Customer-selected AI<br/>Ollama or BYOK endpoint"]
  Services["Customer services<br/>Firecrawl web sources, email"]

  Owner --> Browser
  Browser --> Supabase
  Browser --> API
  API --> Supabase
  API --> DB
  Owner --> Desktop
  Desktop -->|"activate, heartbeat, deactivate"| API
  Desktop --> AppData
  Desktop --> Keychain
  Desktop --> AI
  Desktop --> Services
```

The cloud license API does not store workflow prompts, model outputs, company files, outreach content, provider keys, or local run history.

## Runtime Responsibilities

| Runtime             | Owns                                                                                                                                           | Must not own                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Hosted web app      | Landing page, login, account center, software download, legal pages, admin license console                                                     | Customer business workflow execution                              |
| Cloud backend       | Health checks, license creation, self-service license lookup, activation, heartbeat, deactivation, revocation hooks, payment entitlement hooks | Business prompts, files, outputs, provider keys, campaign content |
| Desktop app         | Company onboarding, Today, Ops & Approvals, Ask, Company workspace, customers, money tools, local search, plans, research, spend ledger, scheduled heartbeats, account settings | Account identity or license generation authority                  |
| Local storage       | Entitlement snapshot, company state (`state.json`), file & memory index (`knowledge.sqlite3`), operational queue/ledger/traces/schedules (`ops.db`)                             | Raw secrets in plaintext state files                              |
| OS credential store | Activation token and customer provider keys                                                                                                    | Searchable business data                                          |

## Hosted Web Route Boundary

`/desktop` and `/local` are not public production web products. They exist so the same Next.js code can render inside the Tauri bundle and during local development.

```mermaid
flowchart TD
  Request["Request for /desktop or /local"] --> Mode{"Production hosted web?"}
  Mode -- "Yes" --> NotFound["Return 404 and noindex headers"]
  Mode -- "No" --> Render["Render local desktop shell"]
  Tauri["Tauri static export<br/>NEXT_PUBLIC_TAURI=1"] --> Render
```

Production protection is implemented at both the route and proxy layers:

- `frontend/src/app/desktop/page.tsx` returns `notFound()` for hosted production builds.
- `frontend/src/proxy.ts` blocks `/desktop`, `/desktop/*`, `/local`, and `/local/*` in hosted production mode.
- Desktop export/build scripts set the Tauri environment so the installed bundle can render the shell.

## License Flow

```mermaid
sequenceDiagram
  actor Owner as Business owner
  participant Web as Account center
  participant API as License API
  participant Desktop as Desktop app
  participant Keychain as OS credential store
  participant Local as Local app data

  Owner->>Web: Sign in
  Web->>API: Request self-service license
  API-->>Web: Show activation key once
  Owner->>Desktop: Enter activation key
  Desktop->>API: Activate with key and machine fingerprint hash
  API-->>Desktop: Return activation token and entitlement
  Desktop->>Keychain: Store activation token
  Desktop->>Local: Store entitlement snapshot
  Desktop-->>Owner: Open local onboarding
  Desktop->>API: Periodic heartbeat
  API-->>Desktop: Refreshed entitlement
```

The desktop activation UI asks for the activation key only. The cloud origin is embedded at build time through `COOP_CLOUD_URL` (or `NEXT_PUBLIC_API_URL`), and the web app defaults to `${NEXT_PUBLIC_SUPABASE_URL}/functions/v1`.

## Cloud License Control Plane Components (`supabase/`)

- `supabase/functions/licenses/index.ts` is the Deno Edge Function serving health, admin, self-service, soft revocation, activation, heartbeat, and deactivation endpoints with strict CORS and request IDs.
- `supabase/functions/licenses/crypto.ts` (tested by `crypto.test.ts`) generates display-safe license keys, keyed HMAC-SHA256 hashes (`LICENSE_KEY_PEPPER`), activation tokens, and Ed25519 entitlement signatures (`LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM`).
- `supabase/migrations/0001_licenses.sql` defines `licenses`, `license_activations`, and `license_events` along with Row-Level Security (RLS) policies.
- Admin routes verify a Supabase JWT with `app_metadata.role = "admin"`; self-service routes verify a signed-in Supabase user session.

## Frontend Components

- `/` presents the product in owner-facing language.
- `/login` and `/signup` handle cloud account access.
- `/account` is the customer account center for license status, activation key generation, and software download.
- `/download` gives the installer entry point.
- `/activate` is a narrow browser fallback for license activation guidance.
- `/admin/licenses` is the admin license console.
- `/privacy`, `/terms`, `/security`, and `/cookies` provide public legal and trust pages.
- `/desktop` is for local development and Tauri rendering only, not hosted production access.

Desktop UI modules are under `frontend/src/components/desktop/`. The owner-facing shell exposes Today, Ops & Approvals, Ask, Company, Customers, and Money in the primary sidebar, plus global `⌘K` Command Palette and `⌘J` slide-over Copilot Drawer. Profile, files, memory (including the 2D Spatial Knowledge Graph), and research are grouped under Company. Settings and License are available through the account menu.

- `local-coop-shell.tsx` is the thin shell and route/state coordinator.
- `navigation.ts` defines the owner-facing primary navigation and account menu destinations.
- `desktop-header.tsx` and `desktop-sidebar.tsx` contain shell chrome.
- `command-palette.tsx` and `copilot-drawer.tsx` provide instant `⌘K` navigation/actions and the `⌘J` slide-over assistant drawer.
- `panels/` contains feature panels such as Today, Ops & Approvals (`operations.tsx`), Ask, Company, Customers, Money, Settings, License, and saved Plans.
- `panels/company.tsx` composes the Company workspace.
- `panels/company-overview.tsx` renders the Company overview.
- `panels/chat-*.tsx` split the Ask surface into session navigation, header controls, message bubbles, composer, empty state, and live progress feedback.
- `viz/` contains interactive visualizations (`knowledge-canvas.tsx`, `donut-chart.tsx`, `funnel-bar.tsx`, `sparkline.tsx`).
- `tools/` contains Money surfaces.
- `shared.tsx` contains reusable desktop UI primitives.
- `markdown.tsx` renders owner-facing assistant output safely and consistently.

## Tauri Runtime Components

Tauri commands are registered in `frontend/src-tauri/src/lib.rs` and delegated to focused modules:

| Module             | Responsibility                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `license.rs`       | Activation, heartbeat, deactivation, entitlement checks.                                          |
| `settings.rs`      | Provider, research, spend-cap, and email settings.                                                |
| `workspace.rs`     | Company profile and onboarding state.                                                             |
| `agent_runtime/`   | Autonomous planner, approval-gated executor, Tauri ops commands, and background heartbeat scheduler. |
| `ops_store/`       | Local SQLite (`ops.db`) for staged action proposals, receipts, token/spend ledger, decision traces, and heartbeat schedules/DLQ. |
| `workflows/`       | Work-plan context assembly, risk/approval policy, and `awaiting_approval` runner.                 |
| `chat.rs`          | Streaming advisor chat, sessions, cancel support, review gates, prompt assembly, and safe progress events. |
| `context_manager.rs` | Bounded company context assembly across profile, files, memory, and history.                    |
| `rag.rs`           | Local document sectioning and compact matching data.                                              |
| `knowledge_store/` | SQLite schema, migrations, document storage, hybrid search, and tests.                            |
| `graph.rs`         | Derived local business memory graph from profile, files, research, customers, and work.           |
| `guardrails.rs`    | Business-topic, source, prompt-injection, secret-disclosure, no-code-execution, and output gates (`guardrails_rules.rs`). |
| `memory.rs`        | Memory commands, profile/work/research memory capture, redaction, and context retrieval.          |
| `memory_store.rs`  | SQLite-backed business memory storage, full-text search, compact matching data, and tests.        |
| `research.rs`      | Research job orchestration and source-backed summaries.                                           |
| `research_sources.rs` | Firecrawl source collection, multi-query planning, source filtering, and relevance tests.       |
| `outreach.rs`      | Leads, campaigns, draft personalization, two-step confirmation, and email sending (`outreach_helpers.rs`). |
| `tools.rs`         | Calculators, pitch review, cap table, watchlist, bookmarks, and local tools.                      |
| `providers.rs`     | Ollama, OpenAI-compatible, Firecrawl, streaming (`providers_stream.rs`), and email (`providers_email.rs`) adapters. |
| `storage.rs`       | Local state read/write and retention caps.                                                        |
| `validation.rs`    | Input, URL, provider, objective, email, and data validation.                                      |
| `security.rs`      | Fingerprinting and safe serialization helpers.                                                    |
| `secrets.rs`       | OS credential storage (keyring first, AES-256-GCM fallback).                                      |
| `types/`           | Typed command payloads and state DTOs split by domain.                                            |

## Local Data Stores

```mermaid
flowchart TD
  State["state.json"]
  SQLite["knowledge.sqlite3"]
  OpsDB["ops.db"]
  Secrets["OS credential store"]
  State -->|"profile, settings summaries, chats, runs, leads, campaigns"| Desktop["Desktop runtime"]
  SQLite -->|"documents, memories, search rows, matching data"| Desktop
  OpsDB -->|"approval queue, receipts, spend ledger, decision traces, heartbeats/DLQ"| Desktop
  Secrets -->|"activation token, provider keys"| Desktop
```

- `state.json` stores lightweight local app state and excludes raw secrets.
- `knowledge.sqlite3` stores local company documents, business memories, search rows, and compact matching data.
- `ops.db` stores staged agent proposals (Morning Approval Queue), immutable execution receipts, monthly token/spend ledger rows, Company Brain decision traces, and scheduled heartbeat jobs with dead-letter queue state.
- OS credential storage keeps activation and provider secrets out of plaintext state.

## Scaling Model

The cloud license Edge Function runs serverless on Supabase Edge (Deno) backed by Supabase Postgres with RLS, so there is no external server fleet to size or patch. License activation uses database constraints and status checks for device binding. Business workflow load scales with the customer's machine or chosen provider rather than the Co-Op cloud control plane.

The desktop storage path is embedded by default so normal customers do not need Docker or database administration. Optional team self-host memory/search services can be added later without changing the cloud license boundary.

## Security Boundaries

- License keys are shown once and stored only as keyed hashes.
- Activation tokens are stored only as keyed hashes in the backend.
- Machine fingerprints are hashed before leaving the desktop runtime.
- Provider API keys are stored locally in OS credential storage.
- Firecrawl is required for source-backed outside-fact workflows such as market, competitor, legal, customer, pricing, investor, risk, and prospect discovery.
- Chat progress events expose only operational state such as context loading, source search, review, and local save. They must not expose hidden prompts, raw retrieved content, provider keys, or model chain-of-thought.
- Guardrails reject prompt-injection attempts, secret disclosure, executable code requests, and unsafe model outputs before results are saved.
- The Tauri shell plugin is not enabled; the desktop app does not expose shell command execution.
- Public insecure provider URLs are rejected outside localhost and private networks.
- Production Edge Function secrets require a strong `LICENSE_KEY_PEPPER`, `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM`, and explicit `CORS_ORIGINS`.
- Hosted production web builds block desktop routes.
- Customer business prompts, files, and outputs do not enter the cloud license plane.
