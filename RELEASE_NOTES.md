# Release Notes

## 2.0.0 (Current)

Co-Op V2 introduces the local-first Agentic OS spine, an interactive desktop workspace, and a zero-server Supabase Edge Functions cloud license control plane.

### Highlights

- **Agentic OS Spine (`ops.db` + `agent_runtime/`)**: Added a dedicated local SQLite operational store and Rust agent runtime supporting the staged **Morning Approval Queue**, immutable execution receipts, configurable **monthly cloud spend caps & token ledger** (warning + 100% hard stop; local Ollama always runs at \$0), **Company Brain decision traces**, and **scheduled background heartbeats** with a dead-letter queue (DLQ).
- **Interactive Desktop UI**: Added the global **Command Palette (`⌘K` / `Ctrl+K`)**, context-aware slide-over **Copilot Drawer (`⌘J` / `Ctrl+J`)**, **Ops & Approvals** workspace, and interactive visual components including the **2D Spatial Knowledge Graph** (`viz/knowledge-canvas.tsx`), donut charts, funnel bars, and sparklines.
- **Supabase Edge Functions License Control Plane**: Replaced the legacy external server with a self-contained Deno Edge Function (`supabase/functions/licenses/`) backed by Postgres RLS (`supabase/migrations/0001_licenses.sql`) and Ed25519 entitlement signing (`LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM`), supporting soft revocation for both customers and admins.
- **Security & Dependency Hardening**: Resolved 25 Dependabot CVE advisories across npm and Cargo dependencies, enforced OS-keyring-first secret storage, and hardened guardrail privacy logging.

### Verification

- Passed `deno check supabase/functions/licenses/index.ts` and `deno test supabase/functions/licenses/crypto.test.ts`.
- Passed frontend `npm test`, `npm run typecheck`, `npm run build`, `npm run build:tauri`, `npm audit --audit-level=low`, and `npm run audit:rust`.
- Passed Rust `cargo test` and `cargo clippy --all-targets -- -D warnings`.

## 1.1.0 - 2026-09-09

This release makes high-risk work actually gated, Ask answers stream as they are written, and campaign send requires a second confirmation before mail goes out.

### Highlights

- Work plans that need approval stay awaiting acceptance. Memory is written only after Accept; Reject does not treat the plan as finished.
- The primary Ask answer streams tokens to the desktop. Cancel stops further research and aborts the stream between chunks.
- Batch campaign send requires Confirm send. Campaign status reflects sent, partial, and failed outcomes instead of a single attempted state.
- Core chat, plans, and file search work without a web-search key. Firecrawl stays required for live research and lead discovery.
- Lead discovery no longer presents invented fit scores for source-page candidates, and generate/send stay blocked until a real email exists.
- File reindex upgrades only company-file vectors that actually came from the provider. Business memories stay in the local lexical space.
- License heartbeat uses the pinned cloud origin from the build, not a URL stored in local state.
- Hidden Connections/integrations UI stays out of Settings until a real consumer exists.

### Verification

- Passed backend tests and backend build.
- Passed frontend typecheck and hosted web build.
- Passed Rust tests and Rust clippy with warnings denied.
- Built the Windows NSIS and MSI installers for Co-Op Desktop 1.1.0.

## 1.0.4 - 2026-06-22

This release reworks the desktop page flow so Company and the other work surfaces scroll like a professional desktop workspace instead of a stack of competing panels.

### Highlights

- Added a shared desktop page scroll container used by dense work surfaces.
- Rebuilt the Company workspace around one page scroll, a compact sticky company bar, and natural tab content.
- Removed nested scroll traps from Company overview, profile, files, memory, and research tabs.
- Made profile forms breathe better with responsive two-column layouts before expanding to denser grids on very wide screens.
- Updated Plans, Customers, Money & tools, and Settings to use page-level scrolling with sticky action rails where helpful.
- Kept Chat as the only intentionally fixed inner-scroll surface because message history and the composer need separate behavior.

### Verification

- Passed backend tests, backend build, and backend npm audit.
- Passed frontend typecheck, hosted build, Tauri static export, frontend npm audit, and Rust advisory audit.
- Passed Rust tests and Rust clippy with warnings denied.
- Built the Windows NSIS and MSI installers for Co-Op Desktop 1.0.4.

## 1.0.3 - 2026-06-22

This release fixes dense desktop layout behavior so owner-facing work areas stay reachable inside constrained windows.

### Highlights

- Reworked the Company profile editor into fixed header, scrollable form, and pinned status/save regions so fields below the fold are no longer trapped.
- Moved Ask options into a bounded overlay so model/review/source controls do not push the conversation body out of view.
- Kept message history padding stable near the composer and reduced scroll jitter in desktop scroll regions.
- Moved the custom date picker popup out of clipped form containers while preserving the custom calendar UI.

### Verification

- Passed backend tests, backend build, and backend npm audit.
- Passed frontend typecheck, hosted build, Tauri static export, frontend npm audit, and Rust advisory audit.
- Passed Rust tests and Rust clippy with warnings denied.
- Built the Windows NSIS and MSI installers for Co-Op Desktop 1.0.3.

## 1.0.2 - 2026-06-21

This release focuses on making Co-Op Desktop calmer, clearer, and easier to maintain as a sellable business product.

### Highlights

- Simplified the installed desktop navigation around owner jobs: Today, Ask, Company, Customers, Money, plus account settings and license access.
- Consolidated profile, files, memory, and research into a single Company workspace with focused tabs and no dead-end overview actions.
- Moved settings and license controls into an Account menu so the sidebar no longer feels like a control panel.
- Hid advanced assistant/source configuration behind Advanced sections while keeping bring-your-own-key, Ollama, Firecrawl, email, and integration paths functional.
- Improved research wording and defaults so every research brief is source-backed and saved into the local company library.
- Reduced the desktop shell from a large monolithic file into focused header, sidebar, navigation, Company panel, and Company overview modules.
- Split Tauri outreach helper logic and tests out of the command module to keep Rust modules under the repository size contract.
- Updated product, architecture, orchestration, operations, audit, and frontend docs to match the simplified desktop information architecture.

### Verification

- Passed backend tests, backend build, and backend npm audit.
- Passed frontend typecheck, hosted build, Tauri static export, frontend npm audit, and Rust advisory audit.
- Passed Rust tests and Rust clippy with warnings denied after the outreach module split.
- Built the Windows NSIS and MSI installers for Co-Op Desktop 1.0.2.

## 1.0.1 - 2026-06-21

This release focuses on making Co-Op Desktop feel clearer and more trustworthy while business work is running.

### Highlights

- Added live chat progress feedback for request understanding, company context, file checks, memory lookup, source search, review, and local save steps.
- Replaced the silent chat waiting state with an inline work panel that shows safe operational progress without exposing hidden chain-of-thought, raw prompts, provider keys, or full retrieved content.
- Improved competitor research by planning multiple focused searches from company profile, offering, buyer, and region context before summarizing results.
- Tightened chat review behavior so extra review adds only material missing concerns instead of repeating the same answer.
- Kept the desktop chat code modular by splitting session navigation, header controls, message bubbles, composer, empty state, and progress feedback into focused components.
- Documented the chat progress contract, source-planning behavior, and release smoke tests.

### Verification

- Passed backend tests, backend build, and backend npm audit.
- Passed frontend typecheck, hosted build, frontend npm audit, Rust audit, Rust tests, and Rust clippy with warnings denied.
- Built the Windows NSIS and MSI installers for Co-Op Desktop 1.0.1.
- Desktop smoke testing should confirm activation, onboarding, chat progress feedback, settings save, plans, files, memory, research, customers, tools, and license heartbeat before distribution.
