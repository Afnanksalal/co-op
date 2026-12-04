# Co-Op Supabase Cloud License Backend

Co-Op's cloud license control plane runs entirely on **Supabase** (Postgres + Auth + Edge Functions) with **zero external server or Docker container to maintain**.

## Deploy in 3 Commands

```bash
# 1. Push the licenses schema & RLS migration
supabase db push

# 2. Set production secrets
supabase secrets set \
  LICENSE_KEY_PEPPER="<64-char-random-hex>" \
  CORS_ORIGINS="https://your-domain.com" \
  LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM="$(cat ed25519-private.pem)"

# 3. Deploy the licenses Edge Function
supabase functions deploy licenses
```

## Endpoints

Base URL: `https://<your-project-ref>.supabase.co/functions/v1/licenses`

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Health check |
| `POST` | `/activate` | License Key | Activate desktop device & issue Ed25519-signed entitlement |
| `POST` | `/heartbeat` | Activation Token | Refresh offline grace window & verify license status |
| `POST` | `/deactivate` | Activation Token | Release device slot on desktop sign-out |
| `GET` | `/mine` | Supabase JWT | List authenticated user's licenses |
| `POST` | `/self-service` | Supabase JWT | Mint solo activation key |
| `DELETE` | `/mine/:id` | Supabase JWT | Soft-revoke user's key (preserves audit events) |
| `GET` | `/` | Admin JWT | List all licenses with active device counts |
| `POST` | `/` | Admin JWT | Generate license key for customer |
| `POST` | `/:id/revoke` | Admin JWT | Admin soft-revoke license & deactivate devices |
