# Co-Op Project Tasks

## Post-Launch V2 Backlog

### Priority: High

#### [ ] Stripe / Polar Billing Webhooks in Supabase Edge Functions
- Add a signed payment-webhook Edge Function under `supabase/functions/` to automatically provision, upgrade, suspend, or revoke `licenses` rows on checkout, renewal, cancellation, and chargeback events.
- Record every billing state transition in `license_events` without logging raw keys or tokens.
- Add Deno unit tests for webhook signature verification and idempotent event replay.

#### [ ] Native Stdio MCP Client & Tool Discovery
- Extend the shipped HTTP Action Connectors (`ops_store/connectors.rs`, `trigger_webhook`) with a local stdio MCP client for dynamic tool discovery and multi-step schemas (filesystem, calendar, CRM).
- Continue routing every mutating MCP tool invocation through the `ops.db` Morning Approval Queue and immutable execution receipts.

#### [ ] macOS & Linux Signed Release Installers
- Add GitHub Actions release workflows for signed and notarized macOS (`.dmg` / universal `.app`) and Linux (`.AppImage` / `.deb`) Tauri bundles alongside Windows NSIS/MSI builds.
- Publish `SHA256SUMS.txt` and release notes automatically per tag.

### Priority: Medium

#### [ ] Desktop Auto-Updater with Signed Manifests
- Wire Tauri updater support backed by signed release manifests so installed desktop users receive security and feature updates cleanly.

#### [ ] Optional Team Self-Host Sync Profile
- Add an explicit opt-in team data-plane profile (external Postgres/Qdrant/Neo4j derived index) while keeping embedded SQLite (`knowledge.sqlite3` + `ops.db`) as the zero-Docker default.

#### [ ] Expanded Frontend & E2E Smoke Coverage
- Expand `frontend/test/` coverage for Ops & Approvals queue actions, spend-cap circuit-breaker warnings, `⌘K` command palette routing, and `⌘J` copilot drawer state.

---

## Completed V1.1 & V2.0 Hardening Archive

All prior hardening items (#9–#20) are complete and shipped in v1.1.0 / v2.0.0:

- [x] **[#9]** Decoupled Firecrawl from core settings and chat (local Ollama works offline).
- [x] **[#10]** Lead discovery honesty: distinguished source candidates vs. verified email contacts; removed invented fit scores.
- [x] **[#11]** Real `awaiting_approval` workflow gate with human Accept/Reject before finalizing plans and writing memory.
- [x] **[#12]** Chat token streaming (`chat-token`) and in-flight run cancellation.
- [x] **[#13]** RAG observability, embedding-space hygiene, and provider batch embeddings with local lexical fallback.
- [x] **[#14]** Removed dead-end Connections/integrations tab until a real consumer exists.
- [x] **[#15]** Outreach send funnel: email-required gating, per-draft preview/edit, honest sent/partial/failed status, and two-step Confirm send (`confirmSend`).
- [x] **[#16]** Hardened local secrets trust (OS keyring first, AES-256-GCM fallback) and redacted guardrail logs.
- [x] **[#17]** Added Rust and frontend test suites (`cargo test`, `npm test`, `deno test`).
- [x] **[#18]** Modularized oversized Rust and frontend modules (`ops_store/`, `agent_runtime/`, `knowledge_store/`, `workflows/`, `viz/`).
- [x] **[#19]** Aligned `docs/AGENT_ORCHESTRATION.md` and repository docs with runtime behavior.
- [x] **[#20]** Surfaced non-fatal local memory/index warnings and operational traces to the owner.
- [x] **[V2]** Built Agentic OS spine (`ops.db`, Morning Approval Queue, spend caps & token ledger, Company Brain decision traces, scheduled heartbeats with DLQ).
- [x] **[V2]** Shipped interactive desktop UI (`⌘K` Command Palette, `⌘J` Copilot Drawer, 2D Spatial Knowledge Graph canvas, interactive charts).
- [x] **[V2]** Migrated cloud license control plane to Supabase Edge Functions + Postgres RLS + Ed25519 entitlement signing.
- [x] **[V2]** Resolved 25 Dependabot security advisories across npm and Cargo dependencies.
- [x] **[V2]** Added Action Connectors (Slack, Discord, n8n, MCP HTTP, Webhook + approval-gated `trigger_webhook`) and Local Folder / Obsidian Vault Sync into the Spatial Knowledge Graph.
