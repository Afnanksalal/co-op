# Feature Restoration Audit

Baseline compared: old Co-Op at `c2c6994`.

Current target: local-first Co-Op Desktop with cloud licensing only.

## Restored Feature Families

```mermaid
mindmap
  root((Co-Op Desktop))
    Private workspace
      Company onboarding
      Company profile
      Business memory
      Company files
      Research library
    Ask
      Advisor chat
      Sessions
      Second look
      Review levels
    Plans
      Work plans
      Decision records
      Risks
      Next steps
    Growth
      Source-backed research
      Leads
      Outreach
      Campaign email
    Money
      Runway
      Pitch review
      Ownership
      Investors
      Calculators
```

## Feature Mapping

| Old feature family               | Current local-first implementation                                                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Startup workspace and onboarding | Stored locally through the desktop workspace profile and first-run onboarding.                                                                                 |
| Advisor chat window              | Restored with session history, advisor area selection, second-look review, company files, live research option, review level, and live progress feedback.      |
| Review gate                      | Restored as bounded local orchestration with no extra review, standard review, sensitive-work review, and full review.                                         |
| Company file intelligence        | Restored as local sectioning, SQLite-backed search, compact matching data, and bounded context assembly.                                                       |
| Business memory                  | Restored as a local derived snapshot from profile, files, research, customers, campaigns, and work history.                                                    |
| Web research                     | Restored through customer-configured Firecrawl. Outside-fact research fails closed when web sources are unavailable instead of producing model-only synthesis. Competitor work uses multiple focused searches before summary. |
| Lead discovery                   | Restored as a live-research workflow that requires source-backed extraction and local deduplication.                                                           |
| Personalized outreach            | Restored with local leads, campaigns, AI-personalized draft generation, and send status.                                                                       |
| Email sending                    | Restored through locally stored Resend or SendGrid keys.                                                                                                       |
| Investor database                | Restored as a local searchable investor surface.                                                                                                               |
| Competitor alerts                | Restored as local alert records with manual refresh.                                                                                                           |
| Pitch deck analyzer              | Restored as local file/notes analysis through the configured provider.                                                                                         |
| Cap table simulator              | Restored as local scenario storage and validation.                                                                                                             |
| Financial calculators            | Restored for runway, burn rate, valuation, and unit economics.                                                                                                 |
| Bookmarks                        | Restored as local bookmark storage.                                                                                                                            |
| Integrations                     | Intentionally removed from Settings UI until a concrete local consumer (e.g., native MCP connector) is wired into `agent_runtime/`.                            |
| Work history & Ops               | Restored and expanded into `ops.db` + `agent_runtime/`: Morning Approval Queue, immutable receipts, spend caps & token ledger, decision traces, and heartbeats. |

## Cloud Boundary

The Supabase cloud license control plane (`supabase/functions/licenses/` + `supabase/migrations/0001_licenses.sql`) is intentionally narrow:

- Supabase-backed account verification and Postgres RLS.
- License generation, soft revocation (customer & admin), and customer self-service keys.
- Device activation with Ed25519 entitlement signing.
- Heartbeat.
- Deactivation.
- License event audit records.
- Health checks.

Cloud does not receive:

- Business prompts.
- Chat messages.
- Company files.
- Research outputs.
- Outreach leads.
- Campaign email bodies.
- Provider API keys.
- Firecrawl keys.
- Email-provider keys.

## Runtime Modules

Tauri runtime modules:

- `license.rs`
- `settings.rs`
- `workspace.rs`
- `agent_runtime/` (`planner.rs`, `executor.rs`, `scheduler.rs`, `commands.rs`)
- `ops_store/` (`proposals.rs`, `ledger.rs`, `decisions.rs`, `schedules.rs`, `schema.rs`)
- `workflows/` (`context.rs`, `policy.rs`, `runner.rs`)
- `chat.rs`
- `context_manager.rs`
- `rag.rs`
- `knowledge_store/`
- `graph.rs`
- `guardrails.rs` and `guardrails_rules.rs`
- `memory.rs`
- `memory_store.rs`
- `research.rs`
- `research_sources.rs`
- `outreach.rs` and `outreach_helpers.rs`
- `tools.rs`
- `providers.rs`, `providers_stream.rs`, `providers_email.rs`
- `storage.rs`
- `validation.rs`
- `security.rs`
- `secrets.rs`
- `types/`
- `constants.rs`

Frontend desktop modules:

- `local-coop-shell.tsx`
- `navigation.ts`
- `desktop-header.tsx`
- `desktop-sidebar.tsx`
- `command-palette.tsx` (`⌘K`) and `copilot-drawer.tsx` (`⌘J`)
- `panels/` (including `operations.tsx`, `company.tsx`, `company-overview.tsx`)
- `viz/` (`knowledge-canvas.tsx`, `donut-chart.tsx`, `funnel-bar.tsx`, `sparkline.tsx`)
- `tools/`
- `shared.tsx`
- `markdown.tsx`

## Production Hardening

- Provider keys and activation tokens are excluded from `state.json`.
- Secrets are stored in OS credential storage first, with AES-256-GCM fallback only when the OS keyring is unavailable.
- Desktop state writes use a temporary file and replacement path to reduce corrupt partial writes.
- Local collections are capped before persistence.
- Campaign generation and sending are bounded per run, require per-draft preview and two-step Confirm send (`confirmSend`), and skip duplicate sent recipients.
- Provider HTTP errors are surfaced with sanitized response bodies.
- Supabase Postgres enforces Row-Level Security (RLS) on all license tables; Edge Function secrets require `LICENSE_KEY_PEPPER`, `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM`, and explicit `CORS_ORIGINS`.
- Hosted production web builds block `/desktop` and `/local`.
- Desktop activation asks business users only for an activation key.

## Remaining Product Bar

Every feature should meet these standards before release:

- Real user action, not a placeholder.
- Plain business wording.
- Clear setup recovery when a provider is missing.
- Local persistence where expected.
- Sanitized errors.
- Bounded scroll regions.
- No raw secret logging.
- Tests for validation, persistence, license, provider, or security-sensitive logic when touched.

## Verification

Required checks:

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

When shipping desktop software, also run:

```bash
cd frontend
npm run tauri:build
```
