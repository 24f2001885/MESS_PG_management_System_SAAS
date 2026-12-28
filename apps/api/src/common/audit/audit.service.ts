import type { Prisma } from '@prisma/client';
import { new_uuidv7 } from '../security/crypto.util';

const SENSITIVE_KEYS = new Set([
  'code',
  'otp',
  'token',
  'access_token',
  'refresh_token',
  'password',
  'password_hash',
  'id_number',
  'aadhaar',
]);

export function mask_phone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) {
    return '****';
  }
  return `***${digits.slice(-4)}`;
}

export function sanitize_audit_changes(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitize_audit_changes(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        continue;
      }
      if (k.toLowerCase().includes('phone') && typeof v === 'string') {
        out[k] = mask_phone(v);
      } else {
        out[k] = sanitize_audit_changes(v);
      }
    }
    return out;
  }
  return value;
}

export interface AuditInput {
  actor_id?: string | null;
  business_id?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  changes?: Record<string, unknown>;
}

export async function write_audit(tx: Prisma.TransactionClient, input: AuditInput): Promise<void> {
  const sanitized = sanitize_audit_changes(input.changes ?? {}) as Prisma.InputJsonValue;
  await tx.auditLog.create({
    data: {
      id: new_uuidv7(),
      actor_id: input.actor_id ?? null,
      business_id: input.business_id ?? null,
      action: input.action,
      entity_type: input.entity_type,
      entity_id: input.entity_id,
      changes: sanitized,
    },
  });
}
