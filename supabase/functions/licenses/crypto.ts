const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LICENSE_KEY_PATTERN = /^COOP-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function canonicalLicenseKey(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidLicenseKey(value: string): boolean {
  return LICENSE_KEY_PATTERN.test(canonicalLicenseKey(value));
}

export function licensePrefix(value: string): string {
  const canonical = canonicalLicenseKey(value);
  return `${canonical.slice(0, 9)}-****`;
}

export function generateLicenseKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join('');
  return `COOP-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

export function generateActivationToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `coop_act_${toBase64Url(bytes)}`;
}

export async function hashSecret(value: string, pepper: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(value));
  return toHex(new Uint8Array(sig));
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

export interface SignableEntitlement {
  licenseId: string;
  activationId?: string;
  customerEmail: string;
  plan: string;
  status: string;
  expiresAt: string | null;
  features: string[];
  offlineGraceEndsAt: string;
}

export function canonicalEntitlementPayload(e: SignableEntitlement): string {
  return [
    'coop-entitlement-v1',
    e.licenseId,
    e.activationId ?? 'none',
    e.customerEmail.toLowerCase(),
    e.plan,
    e.status,
    e.expiresAt ?? 'none',
    e.offlineGraceEndsAt,
    [...e.features].sort().join(','),
  ].join('|');
}

export async function signEntitlementEd25519(
  entitlement: SignableEntitlement,
  pkcs8Pem: string | undefined
): Promise<string | undefined> {
  if (!pkcs8Pem || !pkcs8Pem.trim()) return undefined;
  const der = pemToBytes(pkcs8Pem);
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
  const data = new TextEncoder().encode(canonicalEntitlementPayload(entitlement));
  const sig = await crypto.subtle.sign('Ed25519', key, data);
  return toBase64(new Uint8Array(sig));
}

export async function verifyEntitlementEd25519(
  entitlement: SignableEntitlement,
  signatureBase64: string,
  spkiPem: string
): Promise<boolean> {
  if (!signatureBase64.trim() || !spkiPem.trim()) return false;
  try {
    const der = pemToBytes(spkiPem);
    const key = await crypto.subtle.importKey('spki', der, { name: 'Ed25519' }, false, ['verify']);
    const data = new TextEncoder().encode(canonicalEntitlementPayload(entitlement));
    const sig = fromBase64(signatureBase64);
    return await crypto.subtle.verify('Ed25519', key, sig, data);
  } catch {
    return false;
  }
}

function pemToBytes(pem: string): Uint8Array<ArrayBuffer> {
  const b64 = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  return fromBase64(b64);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
