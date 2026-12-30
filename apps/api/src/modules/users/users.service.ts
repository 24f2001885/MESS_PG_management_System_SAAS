import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  consent_purpose_schema,
  otp_code_schema,
  password_schema,
  phone_schema,
} from '@messmate/shared/schemas/p1';
import { z } from 'zod';
import { write_audit } from '../../common/audit/audit.service';
import { hash_password, new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';
import { AuthService } from '../auth/auth.service';

const update_me_schema = z
  .object({
    full_name: z.string().trim().min(2).max(100).optional(),
    language: z.enum(['en', 'hi']).optional(),
    password: password_schema.optional(),
    date_of_birth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'date_of_birth must be YYYY-MM-DD.')
      .optional(),
  })
  .refine(
    (val) =>
      val.full_name !== undefined ||
      val.language !== undefined ||
      val.password !== undefined ||
      val.date_of_birth !== undefined,
    { message: 'Provide at least one field to update.' },
  );

const delete_me_schema = z.object({
  code: otp_code_schema,
});

const grant_consent_schema = z
  .object({
    purpose: consent_purpose_schema,
    notice_version: z.string().trim().min(1).max(20),
    guardian_phone: phone_schema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.purpose === 'guardian' && !val.guardian_phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['guardian_phone'],
        message: 'guardian_phone is required for guardian consent.',
      });
    }
  });

const withdraw_consent_schema = z.object({
  purpose: consent_purpose_schema,
});

export function is_minor_on_date(dob: Date | null, ref: Date = new Date()): boolean {
  if (!dob) {
    return false;
  }
  const age_cutoff = new Date(
    Date.UTC(ref.getUTCFullYear() - 18, ref.getUTCMonth(), ref.getUTCDate()),
  );
  return dob > age_cutoff;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth_service: AuthService,
  ) {}

  async get_me(user_id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: user_id },
      select: {
        id: true,
        phone: true,
        full_name: true,
        language: true,
        date_of_birth: true,
        is_platform_admin: true,
        created_at: true,
      },
    });
    if (!user) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'User not found.' });
    }

    const memberships = await this.prisma.membership.findMany({
      where: { user_id },
      orderBy: { created_at: 'asc' },
      select: {
        id: true,
        business_id: true,
        property_id: true,
        role: true,
        permissions: true,
        status: true,
        joined_on: true,
      },
    });

    return {
      user: {
        ...user,
        date_of_birth: user.date_of_birth ? user.date_of_birth.toISOString().slice(0, 10) : null,
      },
      memberships,
    };
  }

  async update_me(user_id: string, raw_body: unknown) {
    const body = parse_zod(update_me_schema, raw_body);
    const password_hash = body.password ? await hash_password(body.password) : undefined;

    await this.prisma.user.update({
      where: { id: user_id },
      data: {
        ...(body.full_name !== undefined ? { full_name: body.full_name } : {}),
        ...(body.language !== undefined ? { language: body.language } : {}),
        ...(password_hash !== undefined ? { password_hash } : {}),
        ...(body.date_of_birth !== undefined
          ? { date_of_birth: new Date(`${body.date_of_birth}T00:00:00.000Z`) }
          : {}),
      },
    });

    return this.get_me(user_id);
  }

  async delete_me(user_id: string, raw_body: unknown): Promise<{ deletion_due_on: string }> {
    const body = parse_zod(delete_me_schema, raw_body);
    const user = await this.prisma.user.findUnique({ where: { id: user_id } });
    if (!user || user.deleted_at !== null) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'User not found.' });
    }

    await this.auth_service.verify_otp_for_phone(user.phone, body.code);

    const now = new Date();
    const deletion_due = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user_id },
        data: { deleted_at: now },
      });
      await tx.session.updateMany({
        where: { user_id, revoked_at: null },
        data: { revoked_at: now },
      });
      await write_audit(tx, {
        actor_id: user_id,
        action: 'user.delete_requested',
        entity_type: 'user',
        entity_id: user_id,
        changes: { deletion_due_on: deletion_due.toISOString().slice(0, 10) },
      });
    });

    return { deletion_due_on: deletion_due.toISOString().slice(0, 10) };
  }

  async grant_consent(user_id: string, raw_body: unknown) {
    const body = parse_zod(grant_consent_schema, raw_body);
    return this.prisma.consent.create({
      data: {
        id: new_uuidv7(),
        user_id,
        purpose: body.purpose,
        notice_version: body.notice_version,
        guardian_phone: body.guardian_phone ?? null,
      },
    });
  }

  async withdraw_consent(user_id: string, raw_body: unknown) {
    const body = parse_zod(withdraw_consent_schema, raw_body);
    const now = new Date();
    const updated = await this.prisma.consent.updateMany({
      where: { user_id, purpose: body.purpose, withdrawn_at: null },
      data: { withdrawn_at: now },
    });
    if (updated.count === 0) {
      throw new BadRequestException({
        code: 'CONSENT_NOT_ACTIVE',
        message: 'No active consent found for this purpose.',
      });
    }
    return { purpose: body.purpose, withdrawn_at: now.toISOString() };
  }

  async assert_minor_guardian_consent(user_id: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: user_id },
      select: { date_of_birth: true },
    });
    if (!user || !is_minor_on_date(user.date_of_birth)) {
      return;
    }

    const active_guardian = await this.prisma.consent.findFirst({
      where: { user_id, purpose: 'guardian', withdrawn_at: null },
    });

    if (!active_guardian) {
      throw new BadRequestException({
        code: 'GUARDIAN_CONSENT_REQUIRED',
        message: 'Users under 18 require active guardian consent before joining.',
      });
    }
  }
}
