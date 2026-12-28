import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  invite_create_schema,
  membership_status_schema,
  permission_schema,
} from '@messmate/shared/schemas/p1';
import { z } from 'zod';
import { write_audit } from '../../common/audit/audit.service';
import {
  run_in_tenant_tx,
  STAFF_FORBIDDEN_PERMISSIONS,
} from '../../common/guards/membership.guard';
import { LocalStorageProvider, StorageProvider } from '../../common/providers/storage.provider';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod, today_ist_date } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';
import { UsersService } from '../users/users.service';

const join_request_schema = z.object({
  property_id: z.string().uuid(),
});

const membership_update_schema = z
  .object({
    status: membership_status_schema.optional(),
    permissions: z.array(permission_schema).optional(),
    delivery_address: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (val) =>
      val.status !== undefined ||
      val.permissions !== undefined ||
      val.delivery_address !== undefined,
    { message: 'Provide at least one field to update.' },
  );

const upload_request_schema = z.object({
  content_type: z.string().trim().min(1).max(100),
  size: z.number().int().positive(),
  kind: z.literal('csv_import'),
});

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users_service: UsersService,
    private readonly storage_provider: StorageProvider,
  ) {}

  async create_invite(business_id: string, actor_id: string, raw_body: unknown) {
    const body = parse_zod(invite_create_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: body.property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Property not found.' });
      }

      let target_user = await tx.user.findUnique({ where: { phone: body.phone } });
      if (!target_user) {
        target_user = await tx.user.create({
          data: {
            id: new_uuidv7(),
            phone: body.phone,
            full_name: body.full_name,
            language: 'en',
          },
        });
      }

      const existing = await tx.membership.findFirst({
        where: {
          property_id: body.property_id,
          user_id: target_user.id,
          role: body.role,
        },
      });
      if (existing) {
        throw new ConflictException({
          code: 'MEMBERSHIP_EXISTS',
          message: 'This user already has a membership or invite for this property and role.',
        });
      }

      const membership_id = new_uuidv7();
      await tx.membership.create({
        data: {
          id: membership_id,
          business_id,
          property_id: body.property_id,
          user_id: target_user.id,
          role: body.role,
          permissions: body.role === 'staff' ? body.permissions : [],
          status: 'invited',
        },
      });

      await write_audit(tx, {
        actor_id,
        business_id,
        action: 'membership.invite',
        entity_type: 'membership',
        entity_id: membership_id,
        changes: { phone: body.phone, role: body.role, property_id: body.property_id },
      });

      return {
        membership_id,
        invite_url: `messmate://invite/${membership_id}`,
      };
    });
  }

  async accept_invite(membership_id: string, caller_user_id: string) {
    await this.users_service.assert_minor_guardian_consent(caller_user_id);

    return run_in_tenant_tx(this.prisma, { user_id: caller_user_id }, async (tx) => {
      const membership = await tx.membership.findUnique({ where: { id: membership_id } });
      if (!membership) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Invite not found.' });
      }
      if (membership.user_id !== caller_user_id) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'This invite belongs to a different user.',
        });
      }
      if (membership.status === 'active') {
        throw new ConflictException({
          code: 'INVITE_ALREADY_ACCEPTED',
          message: 'This invite has already been accepted.',
        });
      }
      if (membership.status !== 'invited') {
        throw new ConflictException({
          code: 'INVALID_INVITE_STATE',
          message: 'Invite is no longer valid.',
        });
      }

      const updated = await tx.membership.update({
        where: { id: membership_id },
        data: {
          status: 'active',
          joined_on: today_ist_date(),
        },
      });

      await write_audit(tx, {
        actor_id: caller_user_id,
        business_id: membership.business_id,
        action: 'membership.accept_invite',
        entity_type: 'membership',
        entity_id: membership_id,
      });

      return updated;
    });
  }

  async create_join_request(caller_user_id: string, raw_body: unknown) {
    const body = parse_zod(join_request_schema, raw_body);
    await this.users_service.assert_minor_guardian_consent(caller_user_id);

    return run_in_tenant_tx(
      this.prisma,
      { user_id: caller_user_id, is_admin: true },
      async (tx) => {
        const property = await tx.property.findUnique({ where: { id: body.property_id } });
        if (!property) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Property not found.' });
        }

        const existing = await tx.membership.findFirst({
          where: {
            property_id: body.property_id,
            user_id: caller_user_id,
            role: 'member',
          },
        });
        if (existing) {
          throw new ConflictException({
            code: 'JOIN_REQUEST_EXISTS',
            message: 'A membership or join request already exists for this property.',
          });
        }

        const membership = await tx.membership.create({
          data: {
            id: new_uuidv7(),
            business_id: property.business_id,
            property_id: body.property_id,
            user_id: caller_user_id,
            role: 'member',
            permissions: [],
            status: 'pending',
          },
        });

        await write_audit(tx, {
          actor_id: caller_user_id,
          business_id: property.business_id,
          action: 'membership.join_request',
          entity_type: 'membership',
          entity_id: membership.id,
          changes: { property_id: body.property_id },
        });

        return membership;
      },
    );
  }

  async list_memberships(
    business_id: string,
    caller_user_id: string,
    caller_role: string,
    query: { status?: string; role?: string },
  ) {
    const parsed_status = query.status
      ? parse_zod(membership_status_schema, query.status)
      : undefined;
    return run_in_tenant_tx(this.prisma, { business_id, user_id: caller_user_id }, async (tx) => {
      return tx.membership.findMany({
        where: {
          business_id,
          ...(caller_role === 'member' ? { user_id: caller_user_id } : {}),
          ...(parsed_status ? { status: parsed_status } : {}),
          ...(query.role ? { role: query.role } : {}),
        },
        include: {
          user: {
            select: {
              id: true,
              phone: true,
              full_name: true,
              language: true,
            },
          },
        },
        orderBy: { created_at: 'asc' },
      });
    });
  }

  async update_membership(
    business_id: string,
    membership_id: string,
    actor_id: string,
    raw_body: unknown,
  ) {
    const body = parse_zod(membership_update_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const target = await tx.membership.findFirst({
        where: { id: membership_id, business_id },
      });
      if (!target) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Membership not found.' });
      }

      if (body.permissions !== undefined) {
        if (target.role !== 'staff') {
          throw new BadRequestException({
            code: 'INVALID_ROLE_PERMISSIONS',
            message: 'Permissions can only be assigned to staff memberships.',
          });
        }
        for (const perm of body.permissions) {
          if (STAFF_FORBIDDEN_PERMISSIONS.has(perm)) {
            throw new ForbiddenException({
              code: 'FORBIDDEN_STAFF_PERMISSION',
              message: `Staff cannot be granted ${perm}.`,
            });
          }
        }
      }

      if (target.role === 'owner' && body.status === 'left') {
        const other_active_owners = await tx.membership.count({
          where: {
            business_id,
            role: 'owner',
            status: 'active',
            id: { not: target.id },
          },
        });
        if (other_active_owners === 0) {
          throw new ConflictException({
            code: 'LAST_OWNER_PROTECTED',
            message: 'Cannot remove the last active owner of a business.',
          });
        }
      }

      const updated = await tx.membership.update({
        where: { id: membership_id },
        data: {
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.status === 'active' && !target.joined_on ? { joined_on: today_ist_date() } : {}),
          ...(body.status === 'left' ? { left_on: today_ist_date() } : {}),
          ...(body.permissions !== undefined ? { permissions: body.permissions } : {}),
          ...(body.delivery_address !== undefined
            ? { delivery_address: body.delivery_address }
            : {}),
        },
      });

      await write_audit(tx, {
        actor_id,
        business_id,
        action: 'membership.update',
        entity_type: 'membership',
        entity_id: membership_id,
        changes: {
          ...(body.status !== undefined ? { status: body.status } : {}),
          ...(body.permissions !== undefined ? { permissions: body.permissions } : {}),
        },
      });

      return updated;
    });
  }

  async create_upload_url(business_id: string, raw_body: unknown) {
    const body = parse_zod(upload_request_schema, raw_body);
    return this.storage_provider.create_upload_url({
      business_id,
      content_type: body.content_type,
      size: body.size,
      kind: body.kind,
    });
  }

  async handle_dev_upload(
    encoded_key: string,
    expires: string,
    sig: string,
    content: Buffer,
  ): Promise<{ s3_key: string }> {
    if (
      process.env.NODE_ENV === 'production' ||
      !(this.storage_provider instanceof LocalStorageProvider)
    ) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Route not found.' });
    }
    const key = decodeURIComponent(encoded_key);
    const expires_ms = Number(expires);
    if (
      !Number.isFinite(expires_ms) ||
      !this.storage_provider.verify_signature(key, expires_ms, sig)
    ) {
      throw new ForbiddenException({
        code: 'UPLOAD_URL_EXPIRED',
        message: 'Invalid or expired upload URL.',
      });
    }
    await this.storage_provider.write_object(key, content);
    return { s3_key: key };
  }
}
