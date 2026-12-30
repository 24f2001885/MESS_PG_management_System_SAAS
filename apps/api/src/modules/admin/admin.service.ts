import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { admin_phone_change_schema } from '@messmate/shared/schemas/p1';
import { z } from 'zod';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

const admin_update_business_schema = z
  .object({
    verification_status: z.enum(['pending', 'verified', 'rejected']).optional(),
    suspended: z.boolean().optional(),
    reason: z.string().trim().min(5).max(500),
  })
  .refine((val) => val.verification_status !== undefined || val.suspended !== undefined, {
    message: 'Provide verification_status or suspended.',
  });

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async list_businesses(admin_id: string, verification_status?: string) {
    return run_in_tenant_tx(this.prisma, { user_id: admin_id, is_admin: true }, async (tx) => {
      return tx.business.findMany({
        where: verification_status ? { verification_status } : undefined,
        include: {
          owner: { select: { id: true, full_name: true, phone: true } },
        },
        orderBy: { created_at: 'desc' },
      });
    });
  }

  async update_business(admin_id: string, business_id: string, raw_body: unknown) {
    const body = parse_zod(admin_update_business_schema, raw_body);

    return run_in_tenant_tx(
      this.prisma,
      { business_id, user_id: admin_id, is_admin: true },
      async (tx) => {
        const existing = await tx.business.findUnique({ where: { id: business_id } });
        if (!existing) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Business not found.' });
        }

        const updated = await tx.business.update({
          where: { id: business_id },
          data: {
            ...(body.verification_status !== undefined
              ? { verification_status: body.verification_status }
              : {}),
            ...(body.suspended !== undefined
              ? { suspended_at: body.suspended ? new Date() : null }
              : {}),
          },
        });

        await write_audit(tx, {
          actor_id: admin_id,
          business_id,
          action: 'admin.business.update',
          entity_type: 'business',
          entity_id: business_id,
          changes: {
            verification_status: body.verification_status,
            suspended: body.suspended,
            reason: body.reason,
          },
        });

        return updated;
      },
    );
  }

  async change_user_phone(admin_id: string, target_user_id: string, raw_body: unknown) {
    const body = parse_zod(admin_phone_change_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { user_id: admin_id, is_admin: true }, async (tx) => {
      const target = await tx.user.findUnique({ where: { id: target_user_id } });
      if (!target) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'User not found.' });
      }

      const conflict = await tx.user.findFirst({
        where: { phone: body.phone, id: { not: target_user_id } },
      });
      if (conflict) {
        throw new ConflictException({
          code: 'PHONE_IN_USE',
          message: 'That phone number is already registered to another account.',
        });
      }

      const updated = await tx.user.update({
        where: { id: target_user_id },
        data: { phone: body.phone },
        select: {
          id: true,
          phone: true,
          full_name: true,
          language: true,
          is_platform_admin: true,
        },
      });

      await tx.session.updateMany({
        where: { user_id: target_user_id, revoked_at: null },
        data: { revoked_at: new Date() },
      });

      await write_audit(tx, {
        actor_id: admin_id,
        action: 'admin.user.phone_change',
        entity_type: 'user',
        entity_id: target_user_id,
        changes: {
          old_phone: target.phone,
          new_phone: body.phone,
          reason: body.reason,
        },
      });

      return updated;
    });
  }

  async list_audit_logs(admin_id: string, query: { cursor?: string; limit?: string }) {
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 50) || 50));

    return run_in_tenant_tx(this.prisma, { user_id: admin_id, is_admin: true }, async (tx) => {
      return tx.auditLog.findMany({
        take: limit,
        ...(query.cursor ? { skip: 1, cursor: { id: query.cursor } } : {}),
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      });
    });
  }
}
