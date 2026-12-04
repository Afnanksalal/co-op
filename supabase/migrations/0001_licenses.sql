-- Co-Op Cloud License Control Plane Schema (Supabase Postgres)
-- Owns account license entitlement, device activations, and immutable audit events.
-- Business prompts, files, provider keys, and local run history NEVER leave the desktop app.

create extension if not exists "pgcrypto";

create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  customer_email varchar(255) not null,
  license_hash varchar(128) not null,
  license_prefix varchar(32) not null,
  plan varchar(64) not null default 'solo',
  status varchar(32) not null default 'active',
  seats integer not null default 1 check (seats >= 1),
  max_devices integer not null default 2 check (max_devices >= 1),
  expires_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists licenses_license_hash_idx
  on public.licenses (license_hash);
create index if not exists licenses_customer_email_idx
  on public.licenses (lower(customer_email));
create index if not exists licenses_status_idx
  on public.licenses (status);

create table if not exists public.license_activations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses(id) on delete cascade,
  install_id varchar(128) not null,
  machine_fingerprint_hash varchar(128) not null,
  activation_token_hash varchar(128) not null,
  device_name varchar(255),
  app_version varchar(64),
  status varchar(32) not null default 'active',
  metadata jsonb not null default '{}'::jsonb,
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  deactivated_at timestamptz
);

create unique index if not exists license_activations_token_hash_idx
  on public.license_activations (activation_token_hash);
create unique index if not exists license_activations_active_machine_idx
  on public.license_activations (license_id, machine_fingerprint_hash)
  where status = 'active';
create index if not exists license_activations_license_id_idx
  on public.license_activations (license_id);
create index if not exists license_activations_machine_idx
  on public.license_activations (machine_fingerprint_hash);
create index if not exists license_activations_status_idx
  on public.license_activations (status);

create table if not exists public.license_events (
  id uuid primary key default gen_random_uuid(),
  license_id uuid references public.licenses(id) on delete cascade,
  activation_id uuid references public.license_activations(id) on delete set null,
  event_type varchar(64) not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists license_events_license_id_idx
  on public.license_events (license_id);
create index if not exists license_events_activation_id_idx
  on public.license_events (activation_id);
create index if not exists license_events_type_idx
  on public.license_events (event_type);

-- Lock down direct PostgREST access: only the Edge Function (service_role) reads/writes these tables.
alter table public.licenses enable row level security;
alter table public.license_activations enable row level security;
alter table public.license_events enable row level security;
