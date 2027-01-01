import { Injectable, NotFoundException } from '@nestjs/common';
import { device_token_schema, notice_create_schema } from '@messmate/shared/schemas/p2';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx, type MembershipContext } from '../../common/guards/membership.guard';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class NoticesService {
  constructor(private readonly prisma: PrismaService) {}

  async create_notice(business_id: string, actor_user_id: string, raw_body: unknown) {
    const body = parse_zod(notice_create_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, async (tx) => {
      const property = await tx.property.findFirst({
        where: { id: body.property_id, business_id },
      });
      if (!property) {
        throw new NotFoundException({
          code: 'PROPERTY_NOT_FOUND',
          message: 'Property not found.',
        });
      }

      const notice = await tx.notice.create({
        data: {
          id: new_uuidv7(),
          business_id,
          property_id: body.property_id,
          author_id: actor_user_id,
          title: body.title,
          body: body.body,
        },
      });

      await tx.outboxEvent.create({
        data: {
          id: new_uuidv7(),
          business_id,
          event_type: 'notice.created',
          payload: {
            notice_id: notice.id,
            property_id: body.property_id,
            title: notice.title,
            body: notice.body,
          },
        },
      });

      await write_audit(tx, {
        actor_id: actor_user_id,
        business_id,
        action: 'notice.create',
        entity_type: 'notice',
        entity_id: notice.id,
        changes: { property_id: body.property_id, title: notice.title },
      });

      return notice;
    });
  }

  async list_notices(
    business_id: string,
    actor_user_id: string,
    membership: MembershipContext,
    property_id?: string,
  ) {
    const target_property_id =
      membership.role === 'member' ? membership.property_id : (property_id ?? undefined);

    if (membership.role === 'member') {
      if (!target_property_id || (property_id && property_id !== target_property_id)) {
        return [];
      }
    }

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_user_id }, (tx) =>
      tx.notice.findMany({
        where: {
          business_id,
          ...(target_property_id ? { property_id: target_property_id } : {}),
        },
        orderBy: { created_at: 'desc' },
      }),
    );
  }

  async upsert_device_token(user_id: string, raw_body: unknown) {
    const body = parse_zod(device_token_schema, raw_body);
    return this.prisma.deviceToken.upsert({
      where: { token: body.token },
      update: {
        user_id,
        platform: body.platform,
      },
      create: {
        id: new_uuidv7(),
        user_id,
        token: body.token,
        platform: body.platform,
      },
    });
  }
}
