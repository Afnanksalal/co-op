import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import {
  canonicalEntitlementPayload,
  signEntitlement,
  verifyEntitlementSignature,
  type SignableEntitlement,
} from '../src/modules/licenses/entitlement-signer';

function sampleEntitlement(): SignableEntitlement {
  return {
    licenseId: '11111111-1111-4111-8111-111111111111',
    activationId: '22222222-2222-4222-8222-222222222222',
    customerEmail: 'Founder@Acme.io',
    plan: 'solo',
    status: 'active',
    expiresAt: null,
    features: ['local_data', 'ollama', 'single_workspace'],
    offlineGraceEndsAt: new Date('2026-12-31T00:00:00.000Z'),
  };
}

test('Ed25519 entitlement signing verifies intact payload and rejects tampering', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const entitlement = sampleEntitlement();
  const signature = signEntitlement(entitlement, privateKey);
  assert.ok(signature && signature.length > 40);

  // Valid signature passes
  assert.equal(verifyEntitlementSignature(entitlement, signature, publicKey), true);

  // Tampering with plan fails (prevents local state.json upgrade to enterprise)
  assert.equal(
    verifyEntitlementSignature({ ...entitlement, plan: 'enterprise' }, signature, publicKey),
    false,
  );

  // Tampering with status fails
  assert.equal(
    verifyEntitlementSignature({ ...entitlement, status: 'revoked' }, signature, publicKey),
    false,
  );

  // Tampering with offline grace window fails
  assert.equal(
    verifyEntitlementSignature(
      { ...entitlement, offlineGraceEndsAt: new Date('2099-01-01T00:00:00.000Z') },
      signature,
      publicKey,
    ),
    false,
  );

  // Wrong key pair fails
  const other = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  assert.equal(verifyEntitlementSignature(entitlement, signature, other.publicKey), false);
});

test('canonical payload normalizes email case and feature order deterministically', () => {
  const a = sampleEntitlement();
  const b: SignableEntitlement = {
    ...a,
    customerEmail: 'founder@acme.io',
    features: ['single_workspace', 'local_data', 'ollama'],
  };
  assert.equal(canonicalEntitlementPayload(a), canonicalEntitlementPayload(b));
});

test('signEntitlement returns undefined when private key is not configured', () => {
  assert.equal(signEntitlement(sampleEntitlement(), undefined), undefined);
  assert.equal(signEntitlement(sampleEntitlement(), '   '), undefined);
});
