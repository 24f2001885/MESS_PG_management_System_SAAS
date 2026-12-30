import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type { AuthenticatedRequest } from './auth.guard';

export const REQUIRED_PERMISSION_KEY = 'required_permission';
export const require_permission = (permission: string) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);

export const OWNER_PERMISSIONS = [
  'menu:write',
  'kitchen:read',
  'delivery:write',
  'members:write',
  'payments:record',
  'billing:write',
  'reports:read',
] as const;

export const STAFF_FORBIDDEN_PERMISSIONS = new Set(['billing:write', 'reports:read']);

export interface MembershipContext {
  id: string;
  business_id: string;
  property_id: string | null;
  role: 'owner' | 'staff' | 'member';
  permissions: string[];
}

export interface TenantRequest extends AuthenticatedRequest {
  membership?: MembershipContext;
}

export async function run_in_tenant_tx<T>(
  prisma: PrismaService,
  ctx: { business_id?: string | null; user_id?: string | null; is_admin?: boolean },
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.business_id', ${ctx.business_id ?? ''}, true)`;
    await tx.$executeRaw`SELECT set_config('app.user_id', ${ctx.user_id ?? ''}, true)`;
    await tx.$executeRaw`SELECT set_config('app.is_admin', ${ctx.is_admin ? 'true' : 'false'}, true)`;
    return fn(tx);
  });
}

@Injectable()
export class MembershipGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<TenantRequest>();
    const auth = req.auth;
    if (!auth) {
      return false;
    }

    const raw_business_id = req.params.business_id;
    const business_id = typeof raw_business_id === 'string' ? raw_business_id : undefined;
    if (!business_id) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Business not found.' });
    }

    const required_perm = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    const memberships = await run_in_tenant_tx(
      this.prisma,
      { business_id, user_id: auth.user_id },
      (tx) =>
        tx.membership.findMany({
          where: {
            business_id,
            user_id: auth.user_id,
            status: 'active',
          },
          orderBy: { created_at: 'asc' },
        }),
    );

    if (memberships.length === 0) {
      // Return 404 (not 403) so cross-tenant business IDs never leak existence.
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Business not found.' });
    }

    const owner_row = memberships.find((m) => m.role === 'owner');
    const staff_row = memberships.find((m) => m.role === 'staff');
    const chosen = owner_row ?? staff_row ?? memberships[0]!;

    const effective_perms =
      chosen.role === 'owner'
        ? [...OWNER_PERMISSIONS]
        : chosen.role === 'staff'
          ? chosen.permissions.filter((p) => !STAFF_FORBIDDEN_PERMISSIONS.has(p))
          : [];

    if (required_perm && !effective_perms.includes(required_perm)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You do not have permission for this action.',
      });
    }

    req.membership = {
      id: chosen.id,
      business_id: chosen.business_id,
      property_id: chosen.property_id,
      role: chosen.role as 'owner' | 'staff' | 'member',
      permissions: effective_perms,
    };

    return true;
  }
}
