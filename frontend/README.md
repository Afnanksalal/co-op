# Co-Op Frontend

This package contains the hosted Next.js web app and the React UI rendered inside the Tauri desktop app.

## Responsibilities

Hosted web:

- Public landing page.
- Login and signup.
- Account center.
- Software download page.
- Admin license console.
- Legal and trust pages.
- SEO metadata, sitemap, robots, and `llms.txt`.

Installed desktop UI:

- Local onboarding.
- Today dashboard with interactive metrics and charts.
- Ops & Approvals (Morning Approval Queue, immutable execution receipts, monthly cloud spend caps & token ledger, Company Brain decision traces, scheduled heartbeats & DLQ).
- Ask (streaming advisor chat with cancel support and live progress feedback).
- Company workspace for profile, files, memory (including 2D Spatial Knowledge Graph), and research.
- Customers (source-backed prospect discovery, outreach campaigns, draft preview, two-step send confirmation).
- Money (calculators, pitch review, ownership, investors, watchlist).
- Global Command Palette (`⌘K` / `Ctrl+K`) and slide-over Copilot Drawer (`⌘J` / `Ctrl+J`).
- Account menu for Settings and License.

Hosted production builds must not expose the desktop shell. `/desktop` and `/local` are blocked in hosted production mode and are available only for local development or the Tauri static export.

## Routes

| Route             | Purpose                                           |
| ----------------- | ------------------------------------------------- |
| `/`               | Public product page.                              |
| `/login`          | Cloud account login.                              |
| `/signup`         | Cloud account signup.                             |
| `/account`        | Signed-in account center and activation key flow. |
| `/download`       | Software download entry point.                    |
| `/admin/licenses` | Admin license console.                            |
| `/privacy`        | Privacy policy.                                   |
| `/terms`          | Terms.                                            |
| `/security`       | Security page.                                    |
| `/cookies`        | Cookie policy.                                    |
| `/desktop`        | Desktop shell for Tauri/local development only.   |

## Commands

```bash
npm install
npm run dev
npm test
npm run typecheck
npm run build
npm run build:tauri
npm audit --audit-level=low
npm run audit:rust
npm run tauri:build
```

Command notes:

- `npm test` runs the Node test suite (`frontend/test/*.test.mjs`).
- `npm run build` builds the hosted Next.js app.
- `npm run build:tauri` creates the static export used by Tauri.
- `npm run tauri:build` builds desktop installers.
- `npm run audit:rust` runs the Rust dependency audit wrapper.

## Environment

| Variable                        | Purpose                                                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Supabase project URL for browser auth and default Edge Functions base (`.../functions/v1`).         |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase browser anon key.                                                                          |
| `NEXT_PUBLIC_API_URL`           | Optional override for the license Edge Function base URL (defaults to `${NEXT_PUBLIC_SUPABASE_URL}/functions/v1`). |
| `NEXT_PUBLIC_APP_URL`           | Hosted web app URL.                                                                                 |
| `COOP_CLOUD_URL`                | Optional explicit desktop cloud origin embedded at build time.                                      |

`frontend/src-tauri/build.rs` embeds `COOP_CLOUD_URL` when set (falling back to `NEXT_PUBLIC_API_URL` if provided). In development, the frontend API client falls back to `http://127.0.0.1:54321/functions/v1` when running Supabase locally. The activation screen asks business users only for the activation key.

The installed desktop app works offline with a local Ollama model for core chat, plans, files, and ops. A locally stored Firecrawl key is required only for live web research and source-backed prospect discovery; it is stored in OS credential storage and never sent to the Co-Op cloud license control plane.

Advisor chat shows safe progress feedback while work is running: context loading, file checks, memory lookup, source search, review, and local save. It does not expose hidden chain-of-thought, raw prompts, provider keys, or full retrieved documents. Advanced answer controls are disclosed from the chat options menu instead of being permanently visible.

Competitor work does not rely on one broad web query. The runtime builds a small set of business-specific searches from the saved company profile, owner question, offering, target buyers, and operating region, then filters unrelated sources before generating the answer.

## Code Map

- `src/app/` - web routes, desktop route, metadata, sitemap.
- `src/components/marketing/` - landing page sections.
- `src/components/legal/` - legal page layout helpers.
- `src/components/desktop/` - installed desktop UI.
- `src/components/desktop/navigation.ts` - owner-facing primary navigation and account menu destinations.
- `src/components/desktop/desktop-header.tsx` and `desktop-sidebar.tsx` - shell chrome.
- `src/components/desktop/command-palette.tsx` and `copilot-drawer.tsx` - `⌘K` command palette and `⌘J` slide-over copilot drawer.
- `src/components/desktop/panels/operations.tsx` - Ops & Approvals queue, spend caps, decision traces, and heartbeats.
- `src/components/desktop/panels/company*.tsx` - Company workspace composition for profile, files, memory, and research.
- `src/components/desktop/viz/` - interactive data visualizations including `knowledge-canvas.tsx`, `donut-chart.tsx`, `funnel-bar.tsx`, and `sparkline.tsx`.
- `src/lib/api/` - Supabase Edge Functions license API client.
- `src/lib/desktop/runtime/` - typed React-to-Tauri command boundary.
- `src-tauri/` - Rust desktop runtime.

## Cleanup

Before committing, remove transient output unless a maintainer explicitly wants a release artifact committed:

```powershell
Remove-Item -Recurse -Force .next,out,out-tauri -ErrorAction SilentlyContinue
Remove-Item -Force *.log,*.err.log,*.tsbuildinfo -ErrorAction SilentlyContinue
```
