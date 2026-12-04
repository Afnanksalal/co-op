// Co-Op Cloud License Control Plane — Supabase Edge Function (Deno)
// Replaces the legacy NestJS + Render service with zero cold-start server management.

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import {
  canonicalLicenseKey,
  generateActivationToken,
  generateLicenseKey,
  hashSecret,
  isValidLicenseKey,
  licensePrefix,
  signEntitlementEd25519,
  timingSafeEqualString,
} from './crypto.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PLANS = new Set(['solo', 'team', 'business', 'enterprise']);

interface LicenseRow {
  id: string;
  customer_email: string;
  license_hash: string;
  license_prefix: string;
  plan: string;
  status: string;
  seats: number;
  max_devices: number;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

interface ActivationRow {
  id: string;
  license_id: string;
  machine_fingerprint_hash: string;
  status: string;
}

function corsHeaders(req: Request): Record<string, string> {
  const allowed = (Deno.env.get('CORS_ORIGINS') ?? '*')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin =
    allowed.includes('*') ? '*' : allowed.includes(origin) ? origin : allowed[0] ?? '';

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, apikey, x-client-info, X-Request-Id, X-CoOp-Install-Id',
    'Access-Control-Expose-Headers': 'X-Request-Id',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  req: Request,
  requestId: string,
  status: number,
  body: Record<string, unknown>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
      ...corsHeaders(req),
    },
  });
}

function ok(req: Request, requestId: string, data: unknown, message?: string): Response {
  return jsonResponse(req, requestId, 200, {
    success: true,
    data,
    ...(message ? { message } : {}),
  });
}

function fail(req: Request, requestId: string, status: number, error: string): Response {
  return jsonResponse(req, requestId, status, { success: false, error });
}

function featuresForPlan(plan: string): string[] {
  const common = ['local_data', 'license_heartbeat', 'ollama', 'openai_compatible_byok', 'audit_log'];
  if (plan === 'solo') return [...common, 'single_workspace'];
  if (plan === 'enterprise') {
    return [...common, 'team_workspaces', 'policy_router', 'council_review', 'sso_ready'];
  }
  if (plan === 'business') return [...common, 'team_workspaces', 'policy_router', 'council_review'];
  return [...common, 'team_workspaces', 'council_review'];
}

async function buildEntitlement(license: LicenseRow, activationId?: string) {
  const graceDays = Number(Deno.env.get('LICENSE_OFFLINE_GRACE_DAYS') ?? '14');
  const offlineGraceEndsAt = new Date(Date.now() + graceDays * 86_400_000).toISOString();
  const features = featuresForPlan(license.plan);
  const base = {
    licenseId: license.id,
    activationId,
    customerEmail: license.customer_email,
    plan: license.plan,
    status: license.status,
    seats: license.seats,
    maxDevices: license.max_devices,
    expiresAt: license.expires_at,
    features,
    offlineGraceEndsAt,
  };
  const signature = await signEntitlementEd25519(
    base,
    Deno.env.get('LICENSE_ENTITLEMENT_PRIVATE_KEY_PEM')
  );
  return signature ? { ...base, entitlementSignature: signature } : base;
}

function assertUsable(license: LicenseRow, email?: string): string | null {
  if (license.status !== 'active') return 'License is not active';
  if (license.expires_at && new Date(license.expires_at).getTime() <= Date.now()) {
    return 'License is expired';
  }
  if (email && license.customer_email.toLowerCase() !== email.trim().toLowerCase()) {
    return 'License does not belong to this account';
  }
  return null;
}

async function requireUser(req: Request, adminDb: SupabaseClient) {
  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  const { data, error } = await adminDb.auth.getUser(token);
  if (error || !data.user?.email) return null;
  return {
    id: data.user.id,
    email: data.user.email.toLowerCase(),
    isAdmin: data.user.app_metadata?.role === 'admin',
  };
}

async function toSummaries(db: SupabaseClient, rows: LicenseRow[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const { data: activeRows } = await db
    .from('license_activations')
    .select('license_id')
    .in('license_id', ids)
    .eq('status', 'active');

  const counts = new Map<string, number>();
  for (const row of activeRows ?? []) {
    counts.set(row.license_id, (counts.get(row.license_id) ?? 0) + 1);
  }

  return rows.map((l) => ({
    id: l.id,
    customerEmail: l.customer_email,
    licensePrefix: l.license_prefix,
    plan: l.plan,
    status: l.status,
    seats: l.seats,
    maxDevices: l.max_devices,
    activeDevices: counts.get(l.id) ?? 0,
    expiresAt: l.expires_at,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
  }));
}

function routePath(url: URL): string {
  // Normalize /functions/v1/licenses/... or /licenses/... -> /...
  return url.pathname
    .replace(/^\/functions\/v1\/licenses/, '')
    .replace(/^\/api\/v1\/licenses/, '')
    .replace(/^\/licenses/, '')
    .replace(/\/+$/, '') || '/';
}

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'X-Request-Id': requestId, ...corsHeaders(req) } });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const pepper = Deno.env.get('LICENSE_KEY_PEPPER');
  if (!supabaseUrl || !serviceKey || !pepper || pepper.length < 16) {
    return fail(req, requestId, 500, 'License service is missing required Supabase secrets');
  }

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const subPath = routePath(new URL(req.url));

  try {
    // GET /health
    if (req.method === 'GET' && subPath === '/health') {
      const { error } = await db.from('licenses').select('id').limit(1);
      return ok(req, requestId, {
        status: error ? 'degraded' : 'healthy',
        timestamp: new Date().toISOString(),
        version: '2.0.0',
        runtime: 'supabase-edge',
      });
    }

    // POST /activate
    if (req.method === 'POST' && subPath === '/activate') {
      const body = await req.json();
      const licenseKey = String(body.licenseKey ?? '');
      const installId = String(body.installId ?? '').trim();
      const machineFingerprint = String(body.machineFingerprint ?? '').trim();
      const email = body.email ? String(body.email) : undefined;
      if (!isValidLicenseKey(licenseKey) || !installId || !machineFingerprint) {
        return fail(req, requestId, 400, 'Valid licenseKey, installId, and machineFingerprint are required');
      }

      const keyHash = await hashSecret(canonicalLicenseKey(licenseKey), pepper);
      const { data: license } = await db
        .from('licenses')
        .select('*')
        .eq('license_hash', keyHash)
        .maybeSingle<LicenseRow>();
      if (!license) return fail(req, requestId, 401, 'Invalid license key');

      const unusable = assertUsable(license, email);
      if (unusable) return fail(req, requestId, 403, unusable);

      const machineHash = await hashSecret(machineFingerprint, pepper);
      const activationToken = generateActivationToken();
      const tokenHash = await hashSecret(activationToken, pepper);
      const now = new Date().toISOString();

      const { data: existing } = await db
        .from('license_activations')
        .select('*')
        .eq('license_id', license.id)
        .eq('machine_fingerprint_hash', machineHash)
        .eq('status', 'active')
        .maybeSingle<ActivationRow>();

      let activationId: string;
      if (existing) {
        await db
          .from('license_activations')
          .update({
            install_id: installId,
            activation_token_hash: tokenHash,
            device_name: body.deviceName ?? null,
            app_version: body.appVersion ?? null,
            last_seen_at: now,
          })
          .eq('id', existing.id);
        activationId = existing.id;
      } else {
        const { count } = await db
          .from('license_activations')
          .select('id', { count: 'exact', head: true })
          .eq('license_id', license.id)
          .eq('status', 'active');
        if ((count ?? 0) >= license.max_devices) {
          return fail(req, requestId, 403, `Device limit reached (${license.max_devices} max devices)`);
        }
        const { data: inserted, error: insertErr } = await db
          .from('license_activations')
          .insert({
            license_id: license.id,
            install_id: installId,
            machine_fingerprint_hash: machineHash,
            activation_token_hash: tokenHash,
            device_name: body.deviceName ?? null,
            app_version: body.appVersion ?? null,
            status: 'active',
            activated_at: now,
            last_seen_at: now,
          })
          .select('id')
          .single();
        if (insertErr || !inserted) return fail(req, requestId, 500, 'Failed to create activation');
        activationId = inserted.id;
      }

      await db.from('license_events').insert({
        license_id: license.id,
        activation_id: activationId,
        event_type: 'activated',
        metadata: { appVersion: body.appVersion ?? null },
      });

      const entitlement = await buildEntitlement(license, activationId);
      return ok(req, requestId, { activationToken, entitlement }, 'License activated');
    }

    // POST /heartbeat
    if (req.method === 'POST' && subPath === '/heartbeat') {
      const body = await req.json();
      const activationToken = String(body.activationToken ?? '').trim();
      const machineFingerprint = String(body.machineFingerprint ?? '').trim();
      if (!activationToken || !machineFingerprint) {
        return fail(req, requestId, 400, 'activationToken and machineFingerprint are required');
      }

      const tokenHash = await hashSecret(activationToken, pepper);
      const { data: activation } = await db
        .from('license_activations')
        .select('id, license_id, machine_fingerprint_hash, status')
        .eq('activation_token_hash', tokenHash)
        .eq('status', 'active')
        .maybeSingle<ActivationRow>();
      if (!activation) return fail(req, requestId, 401, 'Invalid activation token');

      const machineHash = await hashSecret(machineFingerprint, pepper);
      if (!timingSafeEqualString(activation.machine_fingerprint_hash, machineHash)) {
        return fail(req, requestId, 401, 'Activation is not valid for this device');
      }

      const { data: license } = await db
        .from('licenses')
        .select('*')
        .eq('id', activation.license_id)
        .maybeSingle<LicenseRow>();
      if (!license) return fail(req, requestId, 401, 'License not found');

      const unusable = assertUsable(license);
      if (unusable) return fail(req, requestId, 403, unusable);

      await db
        .from('license_activations')
        .update({
          last_seen_at: new Date().toISOString(),
          ...(body.appVersion ? { app_version: String(body.appVersion) } : {}),
        })
        .eq('id', activation.id);

      const entitlement = await buildEntitlement(license, activation.id);
      return ok(req, requestId, entitlement, 'License heartbeat accepted');
    }

    // POST /deactivate
    if (req.method === 'POST' && subPath === '/deactivate') {
      const body = await req.json();
      const activationToken = String(body.activationToken ?? '').trim();
      const machineFingerprint = String(body.machineFingerprint ?? '').trim();
      if (!activationToken || !machineFingerprint) {
        return fail(req, requestId, 400, 'activationToken and machineFingerprint are required');
      }

      const tokenHash = await hashSecret(activationToken, pepper);
      const { data: activation } = await db
        .from('license_activations')
        .select('id, license_id, machine_fingerprint_hash, status')
        .eq('activation_token_hash', tokenHash)
        .eq('status', 'active')
        .maybeSingle<ActivationRow>();
      if (!activation) return fail(req, requestId, 401, 'Invalid activation token');

      const machineHash = await hashSecret(machineFingerprint, pepper);
      if (!timingSafeEqualString(activation.machine_fingerprint_hash, machineHash)) {
        return fail(req, requestId, 401, 'Activation is not valid for this device');
      }

      const now = new Date().toISOString();
      await db
        .from('license_activations')
        .update({ status: 'deactivated', deactivated_at: now })
        .eq('id', activation.id);
      await db.from('license_events').insert({
        license_id: activation.license_id,
        activation_id: activation.id,
        event_type: 'deactivated',
        metadata: {},
      });
      return ok(req, requestId, null, 'License deactivated');
    }

    // Authenticated customer & admin routes
    const user = await requireUser(req, db);
    if (!user) return fail(req, requestId, 401, 'Authentication required');

    // GET /mine
    if (req.method === 'GET' && subPath === '/mine') {
      const { data } = await db
        .from('licenses')
        .select('*')
        .eq('customer_email', user.email)
        .order('created_at', { ascending: false })
        .limit(50);
      return ok(req, requestId, await toSummaries(db, (data ?? []) as LicenseRow[]));
    }

    // POST /self-service
    if (req.method === 'POST' && subPath === '/self-service') {
      const { data: existing } = await db
        .from('licenses')
        .select('*')
        .eq('customer_email', user.email)
        .eq('status', 'active');
      const hasUsable = ((existing ?? []) as LicenseRow[]).some(
        (l) => !l.expires_at || new Date(l.expires_at).getTime() > Date.now()
      );
      if (hasUsable) {
        return fail(req, requestId, 400, 'An active license key already exists for this account');
      }
      const key = generateLicenseKey();
      const keyHash = await hashSecret(key, pepper);
      const { data: created, error } = await db
        .from('licenses')
        .insert({
          customer_email: user.email,
          license_hash: keyHash,
          license_prefix: licensePrefix(key),
          plan: 'solo',
          status: 'active',
          seats: 1,
          max_devices: 2,
        })
        .select('*')
        .single<LicenseRow>();
      if (error || !created) return fail(req, requestId, 500, 'Failed to generate license');

      await db.from('license_events').insert({
        license_id: created.id,
        event_type: 'self_service_created',
        metadata: { actor: user.email },
      });

      return ok(
        req,
        requestId,
        {
          id: created.id,
          customerEmail: created.customer_email,
          licenseKey: key,
          licensePrefix: created.license_prefix,
          plan: created.plan,
          status: created.status,
          seats: created.seats,
          maxDevices: created.max_devices,
          expiresAt: created.expires_at,
          createdAt: created.created_at,
        },
        'Activation key generated'
      );
    }

    // DELETE /mine/:licenseId (soft-revoke, preserving audit events)
    if (req.method === 'DELETE' && subPath.startsWith('/mine/')) {
      const licenseId = subPath.slice('/mine/'.length);
      if (!UUID_RE.test(licenseId)) return fail(req, requestId, 400, 'Invalid license ID');

      const { data: license } = await db
        .from('licenses')
        .select('*')
        .eq('id', licenseId)
        .eq('customer_email', user.email)
        .maybeSingle<LicenseRow>();
      if (!license) return fail(req, requestId, 404, 'License not found for this account');

      const now = new Date().toISOString();
      await db
        .from('license_activations')
        .update({ status: 'deactivated', deactivated_at: now })
        .eq('license_id', license.id)
        .eq('status', 'active');
      await db
        .from('licenses')
        .update({ status: 'revoked', updated_at: now })
        .eq('id', license.id);
      await db.from('license_events').insert({
        license_id: license.id,
        event_type: 'revoked_by_customer',
        metadata: { actor: user.email },
      });
      return ok(req, requestId, null, 'Activation key revoked');
    }

    // Admin routes
    if (!user.isAdmin) return fail(req, requestId, 403, 'Admin role required');

    // GET /
    if (req.method === 'GET' && subPath === '/') {
      const { data } = await db
        .from('licenses')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(250);
      return ok(req, requestId, await toSummaries(db, (data ?? []) as LicenseRow[]));
    }

    // POST /
    if (req.method === 'POST' && subPath === '/') {
      const body = await req.json();
      const customerEmail = String(body.customerEmail ?? '').trim().toLowerCase();
      const plan = String(body.plan ?? 'team').trim().toLowerCase();
      const seats = Math.max(1, Math.min(1000, Number(body.seats ?? 1)));
      const maxDevices = Math.max(1, Math.min(100, Number(body.maxDevices ?? 2)));
      if (!customerEmail.includes('@') || !VALID_PLANS.has(plan)) {
        return fail(req, requestId, 400, 'Valid customerEmail and plan are required');
      }

      const key = generateLicenseKey();
      const keyHash = await hashSecret(key, pepper);
      const { data: created, error } = await db
        .from('licenses')
        .insert({
          customer_email: customerEmail,
          license_hash: keyHash,
          license_prefix: licensePrefix(key),
          plan,
          status: 'active',
          seats,
          max_devices: maxDevices,
          expires_at: body.expiresAt ? new Date(String(body.expiresAt)).toISOString() : null,
        })
        .select('*')
        .single<LicenseRow>();
      if (error || !created) return fail(req, requestId, 500, 'Failed to create license');

      await db.from('license_events').insert({
        license_id: created.id,
        event_type: 'admin_created',
        metadata: { actor: user.email, plan },
      });

      return ok(
        req,
        requestId,
        {
          id: created.id,
          customerEmail: created.customer_email,
          licenseKey: key,
          licensePrefix: created.license_prefix,
          plan: created.plan,
          status: created.status,
          seats: created.seats,
          maxDevices: created.max_devices,
          expiresAt: created.expires_at,
          createdAt: created.created_at,
        },
        'License generated'
      );
    }

    // POST /:licenseId/revoke
    if (req.method === 'POST' && subPath.endsWith('/revoke')) {
      const licenseId = subPath.slice(1, -'/revoke'.length);
      if (!UUID_RE.test(licenseId)) return fail(req, requestId, 400, 'Invalid license ID');

      const { data: license } = await db
        .from('licenses')
        .select('*')
        .eq('id', licenseId)
        .maybeSingle<LicenseRow>();
      if (!license) return fail(req, requestId, 404, 'License not found');

      const now = new Date().toISOString();
      await db
        .from('license_activations')
        .update({ status: 'deactivated', deactivated_at: now })
        .eq('license_id', license.id)
        .eq('status', 'active');
      await db
        .from('licenses')
        .update({ status: 'revoked', updated_at: now })
        .eq('id', license.id);
      await db.from('license_events').insert({
        license_id: license.id,
        event_type: 'revoked_by_admin',
        metadata: { actor: user.email, previousStatus: license.status },
      });
      return ok(req, requestId, null, 'License revoked');
    }

    return fail(req, requestId, 404, 'Route not found');
  } catch (err) {
    console.error('[licenses-edge]', err instanceof Error ? err.message : 'Unexpected error');
    return fail(req, requestId, 500, 'Internal server error');
  }
});
