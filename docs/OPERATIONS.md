# Operations

This document covers local development, deployment, release builds, cleanup, and incident response for Co-Op.

## Local Development

Cloud license Edge Function (Supabase local stack):

```bash
supabase start
supabase db push
supabase functions serve licenses
```

Frontend web app:

```bash
cd frontend
npm install
npm run dev
```

Desktop app:

```bash
cd frontend
npm run tauri:dev
```

## Environment

Supabase Edge Function secrets (`supabase secrets set`):

| Secret                                | Required | Notes                                                                              |
| ------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `LICENSE_KEY_PEPPER`                  | Yes      | At least 32 characters; keyed HMAC-SHA256 secret for license & token hashes.       |
| `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` | Yes      | PKCS#8 Ed25519 private key PEM used to sign desktop entitlement payloads.          |
| `CORS_ORIGINS`                        | Yes      | Comma-separated trusted web origins.                                               |
| `LICENSE_OFFLINE_GRACE_DAYS`          | No       | Defaults to 7 days if unset.                                                       |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase into Edge Functions. Never expose `SUPABASE_SERVICE_ROLE_KEY` to browser or desktop clients.

Frontend production:

| Variable                        | Required         | Notes                                                                                                    |
| ------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Yes              | Supabase project URL for browser auth and default Edge Function base (`.../functions/v1`).               |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes              | Supabase browser anon key.                                                                               |
| `NEXT_PUBLIC_API_URL`           | No               | Optional override for the license Edge Function base URL (`https://<ref>.supabase.co/functions/v1`).     |
| `NEXT_PUBLIC_APP_URL`           | Yes              | Hosted app URL for metadata and canonical links.                                                         |
| `COOP_CLOUD_URL`                | Desktop releases | Optional explicit cloud origin baked into the desktop binary.                                            |

`frontend/src-tauri/build.rs` embeds `COOP_CLOUD_URL` when set (falling back to `NEXT_PUBLIC_API_URL` if provided). Business users should never be asked for a cloud URL during activation.

## Verification

Cloud license Edge Function (Deno):

```bash
deno check supabase/functions/licenses/index.ts
deno test supabase/functions/licenses/crypto.test.ts
```

Frontend and desktop shell:

```bash
cd frontend
npm test
npm run typecheck
npm run build
npm run build:tauri
npm audit --audit-level=low
npm run audit:rust
```

Rust runtime:

```bash
cd frontend/src-tauri
cargo test
cargo clippy --all-targets -- -D warnings
```

Desktop installer:

```bash
cd frontend
npm run tauri:build
```

## Release Checklist

1. Confirm no transient local logs remain:

   ```bash
   rg --files -g "*.log" -g "*.err.log" -g "*.tsbuildinfo"
   ```

2. Confirm `deno check` and `deno test` pass for `supabase/functions/licenses/`.
3. Confirm frontend `npm test`, `typecheck`, hosted `build`, `build:tauri`, `npm audit`, and `audit:rust` pass.
4. Confirm Rust `cargo test` and `cargo clippy --all-targets -- -D warnings` pass.
5. Build desktop installers with `npm run tauri:build` when delivering software.
6. Smoke test hosted web routes: `/`, `/login`, `/signup`, `/account`, `/download`, `/privacy`, `/terms`, `/security`, `/cookies`, and `/admin/licenses`.
7. Confirm hosted production `/desktop` and `/local` return 404.
8. Smoke test desktop first run: activate with a key, complete onboarding, open Today, test `⌘K` Command Palette and `⌘J` Copilot Drawer, open Ops & Approvals (queue, spend cap, decision traces, heartbeats), ask a streaming question with cancel, open Company (profile, files, memory + 2D Spatial Knowledge Graph, research), run a plan, and refresh license heartbeat.
9. Smoke test account key management: generate a key, copy it while visible, soft-revoke it, confirm it disappears from active keys, and confirm a fresh key can be generated.
10. Confirm production `CORS_ORIGINS` are restricted.
11. Confirm `LICENSE_KEY_PEPPER` and `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` are strong and not reused from development.
12. Confirm guardrails block prompt-injection, secret-disclosure, off-topic, and executable-code requests.
13. Clean generated folders that should not be committed.

## Cleanup

Generated folders and local run artifacts should not be committed:

```powershell
Remove-Item -Recurse -Force frontend/.next -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force frontend/out -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force frontend/out-tauri -ErrorAction SilentlyContinue
Remove-Item -Force frontend/*.log, frontend/*.err.log, frontend/*.tsbuildinfo -ErrorAction SilentlyContinue
```

Keep `frontend/src-tauri/target/release/bundle/` only when you are intentionally delivering release installers locally. Do not commit generated binaries unless a maintainer explicitly asks for versioned release artifacts.

## Cloud License Deployment (Supabase)

1. Push the Postgres schema and RLS migration:

   ```bash
   supabase db push
   ```

2. Set production secrets:

   ```bash
   supabase secrets set \
     LICENSE_KEY_PEPPER="<64-char-random-hex>" \
     CORS_ORIGINS="https://your-domain.com" \
     LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM="$(cat ed25519-private.pem)"
   ```

3. Deploy the Edge Function:

   ```bash
   supabase functions deploy licenses
   ```

4. Verify `GET https://<your-project-ref>.supabase.co/functions/v1/licenses/health`.
5. Verify CORS from the hosted web origin.
6. Verify admin license listing with an admin Supabase user.
7. Verify activation and heartbeat from a desktop build pointed at the production Supabase project.

## Frontend Deployment

1. Set public Supabase and app URL variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`).
2. Run `npm run build`.
3. Deploy the Next.js app (e.g., Vercel or Node host).
4. Confirm `/desktop` and `/local` are blocked in production hosted mode.
5. Confirm metadata, `robots.txt`, sitemap, `llms.txt`, legal pages, login, account center, and download flow render correctly.

## Desktop Release

1. Set `COOP_CLOUD_URL` to the deployed Supabase cloud origin (or `NEXT_PUBLIC_API_URL` to `https://<ref>.supabase.co/functions/v1`).
2. Run:

   ```bash
   cd frontend
   npm run build:tauri
   npm run tauri:build
   ```

3. Install the generated build on a clean machine or VM.
4. Activate with a test license key.
5. Verify only the activation key is requested.
6. Verify heartbeat, onboarding, settings save, streaming chat & progress feedback, Ops & Approvals, `⌘K`/`⌘J`, plan, Company profile, file import/search, memory save/search + 2D graph, research, customers, money tools, and license refresh.

## Existing User Provisioning

Existing Supabase users can self-provision a solo activation key directly from `/account` (`POST /self-service`). For bulk enterprise issuance, administrators generate keys from `/admin/licenses` (`POST /`) and distribute the one-time raw keys securely.

## Rust Audit Policy

Run `npm run audit:rust` from `frontend/`. The script denies RustSec warnings and carries an explicit upstream Tauri/wry GTK3/glib/unic/proc-macro advisory allowlist where patched upstream releases are not yet available. Revisit the allowlist on every Tauri upgrade and remove entries as soon as patched releases exist.

## Incident Response

For a suspected license, entitlement, or secret incident:

1. Rotate affected Supabase secrets (`supabase secrets set`) and cloud credentials.
2. Revoke or suspend affected licenses (`POST /:id/revoke`).
3. Inspect `license_events` in Supabase Postgres for activation, heartbeat, and deactivation history.
4. Preserve Edge Function logs without exposing raw secrets.
5. Audit recent commits for accidentally committed logs, generated output, or secrets.
6. Ship a desktop update only after Deno, frontend, and Rust checks pass.
7. Communicate remediation through `contact@co-op.software` when external reporters are involved.
