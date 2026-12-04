# Security

Report security issues privately to `contact@co-op.software`.

Please do not open public GitHub issues for vulnerabilities, leaked secrets, license bypasses, payment entitlement bypasses, or local data exposure reports. Include a reproduction path, affected commit or release, operating system, and whether the issue affects the cloud backend, hosted web app, or installed desktop runtime.

## Security Model

Co-Op has two main security boundaries:

```mermaid
flowchart LR
  Cloud["Cloud license service<br/>accounts, licenses, entitlement"]
  Desktop["Installed desktop app<br/>business work and local data"]
  Local["Local storage<br/>state, files, secrets"]
  External["Customer-selected providers<br/>AI, web research, email"]

  Desktop --> Local
  Desktop -->|"activation, heartbeat, deactivation"| Cloud
  Desktop -->|"only when configured by customer"| External
```

The cloud backend must not receive customer workflow prompts, model outputs, company files, provider API keys, campaign content, or local run history.

## Current Protections

- Cloud authentication uses Supabase sessions.
- Supabase Postgres enforces Row-Level Security (RLS) on `licenses`, `license_activations`, and `license_events` via `supabase/migrations/0001_licenses.sql`; all privileged mutations run through the `licenses` Edge Function using the service role.
- Admin license endpoints require a Supabase user with `app_metadata.role = "admin"`.
- License keys and activation tokens are never stored raw by the cloud control plane.
- License keys and activation tokens are stored as keyed SHA-256 HMAC hashes using `LICENSE_KEY_PEPPER`.
- Entitlement payloads are signed with Ed25519 using `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` so desktop clients can verify entitlement integrity.
- Desktop activation sends a machine fingerprint hash, not raw hardware identifiers.
- Desktop activation tokens and provider API keys are stored in OS credential storage.
- Edge Function CORS is restricted to explicit `CORS_ORIGINS` in production.
- HTTP provider URLs are validated so public insecure endpoints are rejected outside localhost/private networks.
- Deno typecheck/unit tests, frontend `npm test` + `npm audit`, and Rust `audit:rust` + `cargo clippy` are part of release checks.
- Hosted production web builds block `/desktop` and `/local` routes so the installed software is not exposed as a public web dashboard.

## Local Secret Threat Model

Co-Op treats the OS keyring (Windows Credential Manager, macOS Keychain, Linux Secret Service) as the primary store for high-value credentials (provider API keys, activation tokens, and email service keys).

- **OS Keyring First:** Secrets are written to the OS keyring first. When OS keyring storage succeeds, any stale fallback entry in `secrets.json` is deleted. If both stores contain a value, the OS keyring always takes precedence.
- **File-Backed Storage Fallback:** An AES-256-GCM encrypted file (`secrets.json`) is used **only** when the OS credential store is unavailable (e.g. headless environments or broken credential services). Its key is derived from `SHA-256(service | install_id | machine_fingerprint)`, which is **not** hardware-bound (no TPM/Secure Enclave guarantee); an attacker with read access to the local user's app data directory and machine environment can derive it.
- **Guardrail Privacy:** Production guardrail logs record only safe operational metadata (action, rule category, risk flags) and never raw user inputs, prompt snippets, file contents, or secret tokens.
- **Non-Goals:** Local attackers with root/administrator access or full process-level control over the local user account.

## Secret Handling Rules

Never log, commit, paste into issues, or serialize:

- Raw license keys.
- Activation tokens.
- Supabase service role keys.
- Provider API keys.
- Firecrawl, Resend, SendGrid, or integration keys.
- Customer prompts, workflow outputs, company files, campaign content, or local run history.

If a secret is exposed, rotate it immediately and assume any dependent token or license may need revocation.

## Operator Checklist

- Use HTTPS for every production origin.
- Restrict Supabase Edge Function `CORS_ORIGINS` to trusted domains.
- Keep `LICENSE_KEY_PEPPER` and `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` in Supabase Secrets (`supabase secrets set`), never in source control or logs.
- Verify Supabase Postgres RLS policies from `supabase/migrations/0001_licenses.sql` remain enabled on all license tables.
- Rotate `LICENSE_KEY_PEPPER` only with a planned migration because existing license hashes depend on it.
- Keep Supabase service role keys out of browsers, desktop clients, and public logs.
- Keep Supabase admin roles (`app_metadata.role = "admin"`) tightly controlled.
- Run `deno check supabase/functions/licenses/index.ts` and `deno test supabase/functions/licenses/crypto.test.ts`.
- Run `npm test` and `npm audit --audit-level=low` in `frontend/`.
- Run `npm run audit:rust` from `frontend/`.
- Run `cargo test` and `cargo clippy --all-targets -- -D warnings` from `frontend/src-tauri/`.
- Remove transient logs and generated folders before committing.

## Dependency Audit Notes

The Rust audit script carries an explicit upstream Tauri/wry GTK3/glib/unic/proc-macro advisory allowlist where patched upstream releases are not yet available. Review that allowlist on every Tauri upgrade and remove entries as soon as the dependency graph can be updated.

## Supported Versions

Security fixes target the active `main` branch and the latest desktop release artifacts produced from it. Older local builds should be updated after a security release.
