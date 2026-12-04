import { sign, verify } from 'node:crypto';

export interface SignableEntitlement {
  licenseId: string;
  activationId?: string;
  customerEmail: string;
  plan: string;
  status: string;
  expiresAt: Date | string | null;
  features: string[];
  offlineGraceEndsAt: Date | string;
}

export function canonicalEntitlementPayload(entitlement: SignableEntitlement): string {
  const expiresIso =
    entitlement.expiresAt instanceof Date
      ? entitlement.expiresAt.toISOString()
      : (entitlement.expiresAt ?? 'none');
  const graceIso =
    entitlement.offlineGraceEndsAt instanceof Date
      ? entitlement.offlineGraceEndsAt.toISOString()
      : entitlement.offlineGraceEndsAt;
  const sortedFeatures = [...entitlement.features].sort().join(',');

  return [
    'coop-entitlement-v1',
    entitlement.licenseId,
    entitlement.activationId ?? 'none',
    entitlement.customerEmail.toLowerCase(),
    entitlement.plan,
    entitlement.status,
    expiresIso,
    graceIso,
    sortedFeatures,
  ].join('|');
}

export function signEntitlement(
  entitlement: SignableEntitlement,
  privateKeyPem: string | undefined,
): string | undefined {
  if (!privateKeyPem || !privateKeyPem.trim()) {
    return undefined;
  }
  const normalizedPem = privateKeyPem.replace(/\\n/g, '\n');
  const payload = Buffer.from(canonicalEntitlementPayload(entitlement), 'utf8');
  return sign(null, payload, normalizedPem).toString('base64');
}

export function verifyEntitlementSignature(
  entitlement: SignableEntitlement,
  signatureBase64: string,
  publicKeyPem: string,
): boolean {
  if (!signatureBase64.trim() || !publicKeyPem.trim()) {
    return false;
  }
  const normalizedPem = publicKeyPem.replace(/\\n/g, '\n');
  const payload = Buffer.from(canonicalEntitlementPayload(entitlement), 'utf8');
  try {
    return verify(null, payload, normalizedPem, Buffer.from(signatureBase64, 'base64'));
  } catch {
    return false;
  }
}
