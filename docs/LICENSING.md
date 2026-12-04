# Licensing

Co-Op uses a Supabase-hosted cloud license control plane (`supabase/functions/licenses/` + `supabase/migrations/0001_licenses.sql`) with local desktop activation state. Customers sign in on the web to manage their account and activation key, then run the installed desktop app locally.

## Goals

- Let business users activate the desktop app with one key.
- Keep the cloud backend responsible for entitlement, device limits, revocation, and payment hooks.
- Keep business workflows, prompts, files, and outputs out of the cloud license plane.
- Store no raw license keys or activation tokens in the database.
- Allow offline work for a controlled grace window after a successful heartbeat.

## License Tables

```mermaid
erDiagram
  licenses ||--o{ license_activations : has
  licenses ||--o{ license_events : records

  licenses {
    uuid id
    text customer_email
    text license_hash
    text license_prefix
    text plan
    text status
    int seats
    int max_devices
    timestamptz expires_at
    jsonb metadata
    timestamptz created_at
    timestamptz updated_at
  }

  license_activations {
    uuid id
    uuid license_id
    text install_id
    text machine_fingerprint_hash
    text activation_token_hash
    text device_label
    text app_version
    text status
    timestamptz activated_at
    timestamptz last_seen_at
  }

  license_events {
    uuid id
    uuid license_id
    uuid activation_id
    text event_type
    jsonb metadata
    timestamptz created_at
  }
```

## Stored Fields

License records store:

- Customer email.
- Keyed `license_hash`.
- Display-safe `license_prefix`.
- Plan, status, seats, and maximum devices.
- Optional expiry.
- Operator metadata.
- Creation and update timestamps.

Activation records store:

- License ID.
- Install ID.
- Machine fingerprint hash.
- Activation token hash.
- Generated device label.
- App version.
- Status.
- Activation and heartbeat timestamps.

The raw activation key is returned only at creation time and is not persisted.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Created
  Created --> Active: issued to customer
  Active --> Activated: desktop activation
  Activated --> Heartbeat: periodic check
  Heartbeat --> Activated: entitlement refreshed
  Activated --> OfflineGrace: heartbeat missed
  OfflineGrace --> Activated: heartbeat succeeds
  OfflineGrace --> Blocked: grace elapsed
  Active --> Revoked: admin/payment revocation
  Activated --> Revoked: admin/payment revocation
  Revoked --> [*]
  Blocked --> [*]
```

1. Admin or self-service flow creates or retrieves an active license for the signed-in account.
2. The Supabase `licenses` Edge Function generates a license key and stores a keyed HMAC-SHA256 hash (`LICENSE_KEY_PEPPER`).
3. Account center shows the raw key once.
4. Desktop asks the user only for the activation key.
5. Desktop sends the key, install ID, app version, generated device label, and machine fingerprint hash to the Edge Function.
6. Edge Function validates license status, expiry, and device capacity against Postgres.
7. Edge Function returns an activation token and an Ed25519-signed entitlement payload (`LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM`).
8. Desktop stores the activation token in OS credential storage and stores entitlement metadata locally.
9. Desktop sends heartbeat calls with the activation token and machine fingerprint hash.
10. Edge Function updates `last_seen_at` and returns a refreshed signed entitlement.
11. Desktop can deactivate locally and ask the Edge Function to mark the activation inactive.

## Endpoints

Base URL: `https://<your-project-ref>.supabase.co/functions/v1/licenses`

| Endpoint                      | Caller                 | Purpose                                                 |
| ----------------------------- | ---------------------- | ------------------------------------------------------- |
| `GET /health`                 | Public                 | Service health check.                                   |
| `GET /`                       | Admin web user         | List license records with active device counts.         |
| `POST /`                      | Admin web user         | Generate an admin-issued license.                       |
| `POST /:id/revoke`            | Admin web user         | Admin soft-revoke license and deactivate devices.       |
| `GET /mine`                   | Signed-in account user | Read account licenses.                                  |
| `POST /self-service`          | Signed-in account user | Mint a solo activation key.                             |
| `DELETE /mine/:id`            | Signed-in account user | Soft-revoke an owned generated key (preserves audit).   |
| `POST /activate`              | Desktop app            | Activate one installed device & issue signed entitlement. |
| `POST /heartbeat`             | Desktop app            | Refresh entitlement and last-seen state.                |
| `POST /deactivate`            | Desktop app            | Deactivate the current install.                         |

Admin endpoints require a Supabase user whose `app_metadata.role` is `admin`. Account self-service endpoints require a valid signed-in Supabase user JWT. All tables (`licenses`, `license_activations`, `license_events`) have Row-Level Security (RLS) enabled in `supabase/migrations/0001_licenses.sql`.

## Offline Grace

`LICENSE_OFFLINE_GRACE_DAYS` controls how long an active desktop entitlement remains usable after the latest successful heartbeat.

The desktop runtime refuses protected workflow execution when:

- License status is not active.
- License is expired.
- Activation is missing.
- Offline grace has elapsed.
- Local activation state fails validation.

The UI should explain the issue in plain language and offer a refresh or reactivation path.

## Payment Entitlement Boundary

Payment providers should update license status, expiry, plan, seats, max devices, and metadata through trusted server-side code. Payment webhooks must never expose raw activation keys or activation tokens.

Recommended payment events:

- Payment succeeded: activate or extend entitlement.
- Subscription changed: update plan, seats, max devices, or expiry.
- Payment failed: mark at risk or set a short grace period.
- Subscription canceled: set expiry or revoke at the configured business point.
- Chargeback or abuse: revoke license and record an event.

## Provisioning Existing Users

Existing Supabase users can mint their own solo activation key immediately upon signing into `/account` via `POST /self-service`. For bulk enterprise or partner issuance, administrators can issue keys through `/admin/licenses` (`POST /`) and distribute the one-time raw keys through a secure channel.

## Pepper & Signing Key Rotation

`LICENSE_KEY_PEPPER` is part of the keyed license and activation-token HMAC-SHA256 hash. Rotating it invalidates existing hashes unless the Edge Function supports dual verification during a migration window. `LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM` signs entitlement payloads with Ed25519; rotating it requires updating any desktop public-key verification pins in lockstep.

Do not rotate casually. Plan rotation as a security event with:

- New secret deployment via `supabase secrets set`.
- Dual-read migration or license reissue strategy.
- Customer support plan.
- Audit of affected activations.

Lost activation keys should be handled by issuing a replacement key and revoking the old license. Do not build raw-key recovery.

## Customer Key Soft Revocation

The account center allows a customer to revoke an owned generated activation key (`DELETE /mine/:id`). This soft-revokes the license, deactivates its active device slots, and preserves `license_events` audit history while keeping the customer account intact so a fresh key can be generated.

Admin, payment, chargeback, and abuse actions use `POST /:id/revoke`, which also soft-revokes the license, deactivates devices, and records audit metadata in `license_events`.

## Logging Rules

Never log:

- Raw activation keys.
- Activation tokens.
- Machine fingerprint source values.
- Provider keys.
- Customer prompts or workflow outputs.

Log only safe identifiers such as request IDs, license prefixes, event types, and sanitized errors.
