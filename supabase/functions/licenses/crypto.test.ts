import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  canonicalEntitlementPayload,
  generateActivationToken,
  generateLicenseKey,
  hashSecret,
  isValidLicenseKey,
  licensePrefix,
  signEntitlementEd25519,
  timingSafeEqualString,
  verifyEntitlementEd25519,
} from './crypto.ts';

Deno.test('license key generation, validation, and HMAC hashing', async () => {
  const key = generateLicenseKey();
  assert(isValidLicenseKey(key));
  assert(licensePrefix(key).endsWith('-****'));

  const token = generateActivationToken();
  assert(token.startsWith('coop_act_'));

  const h1 = await hashSecret(key, 'test-pepper-1234567890');
  const h2 = await hashSecret(key, 'test-pepper-1234567890');
  assertEquals(h1.length, 64);
  assert(timingSafeEqualString(h1, h2));
  assert(!timingSafeEqualString(h1, '0'.repeat(64)));
});

Deno.test('Ed25519 entitlement signing verifies intact payload and rejects tampering', async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;

  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const toPem = (bytes: Uint8Array, label: string) => {
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return `-----BEGIN ${label}-----\n${btoa(bin)}\n-----END ${label}-----`;
  };
  const privPem = toPem(pkcs8, 'PRIVATE KEY');
  const pubPem = toPem(spki, 'PUBLIC KEY');

  const entitlement = {
    licenseId: '11111111-1111-4111-8111-111111111111',
    activationId: '22222222-2222-4222-8222-222222222222',
    customerEmail: 'Founder@Acme.io',
    plan: 'solo',
    status: 'active',
    expiresAt: null,
    features: ['local_data', 'ollama', 'single_workspace'],
    offlineGraceEndsAt: '2026-12-31T00:00:00.000Z',
  };

  assert(canonicalEntitlementPayload(entitlement).includes('founder@acme.io'));
  const sig = await signEntitlementEd25519(entitlement, privPem);
  assert(sig && sig.length > 40);

  assertEquals(await verifyEntitlementEd25519(entitlement, sig, pubPem), true);
  assertEquals(
    await verifyEntitlementEd25519({ ...entitlement, plan: 'enterprise' }, sig, pubPem),
    false
  );
  assertEquals(
    await verifyEntitlementEd25519({ ...entitlement, status: 'revoked' }, sig, pubPem),
    false
  );
});
