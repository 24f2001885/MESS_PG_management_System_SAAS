import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ticket_create_schema,
  ticket_message_create_schema,
  ticket_patch_schema,
  type TicketStatus,
} from '@messmate/shared/schemas/p2';
import { assert_safe_storage_key } from '../../common/providers/storage.provider';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}

  private validate_ticket_s3_key(s3_key: string | undefined, business_id: string | null): void {
    if (!s3_key) {
      return;
    }
    assert_safe_storage_key(s3_key);
    if (business_id && !s3_key.startsWith(`businesses/${business_id}/tickets/`)) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_KEY',
        message: 'Attachment key does not belong to this business.',
      });
    }
  }

  async create_ticket(user_id: string, raw_body: unknown) {
    const body = parse_zod(ticket_create_schema, raw_body);
    const business_id = body.business_id ?? null;
    this.validate_ticket_s3_key(body.s3_key, business_id);

    if (business_id) {
      const membership = await this.prisma.membership.findFirst({
        where: {
          business_id,
          user_id,
          status: { in: ['active', 'on_notice'] },
        },
      });
      if (!membership) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'Active membership is required to file a business ticket.',
        });
      }
    }

    const now = new Date();
    const is_urgent = body.category === 'safety';

    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      const ticket = await tx.ticket.create({
        data: {
          id: new_uuidv7(),
          business_id,
          created_by: user_id,
          category: body.category,
          subject: body.subject,
          status: 'open',
          is_urgent,
          last_activity_at: now,
        },
      });

      await tx.ticketMessage.create({
        data: {
          id: new_uuidv7(),
          ticket_id: ticket.id,
          business_id,
          sender_id: user_id,
          body: body.body,
          s3_key: body.s3_key ?? null,
        },
      });

      await tx.outboxEvent.create({
        data: {
          id: new_uuidv7(),
          business_id,
          event_type: 'ticket.created',
          payload: {
            ticket_id: ticket.id,
            business_id,
            created_by: user_id,
            category: ticket.category,
            is_urgent: ticket.is_urgent,
            subject: ticket.subject,
          },
        },
      });

      return ticket;
    });
  }

  async list_tickets(user_id: string, is_admin: boolean, business_id?: string) {
    if (is_admin) {
      return this.prisma.ticket.findMany({
        where: business_id ? { business_id } : undefined,
        orderBy: [{ is_urgent: 'desc' }, { last_activity_at: 'desc' }],
      });
    }

    const staff_memberships = await this.prisma.membership.findMany({
      where: {
        user_id,
        role: { in: ['owner', 'staff'] },
        status: 'active',
      },
      select: { business_id: true },
    });
    const managed_business_ids = staff_memberships.map((m) => m.business_id);

    return this.prisma.ticket.findMany({
      where: {
        ...(business_id ? { business_id } : {}),
        OR: [
          { created_by: user_id },
          ...(managed_business_ids.length > 0
            ? [{ business_id: { in: managed_business_ids } }]
            : []),
        ],
      },
      orderBy: [{ is_urgent: 'desc' }, { last_activity_at: 'desc' }],
    });
  }

  private async load_accessible_ticket(ticket_id: string, user_id: string, is_admin: boolean) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticket_id },
    });
    if (!ticket) {
      throw new NotFoundException({
        code: 'TICKET_NOT_FOUND',
        message: 'Ticket not found.',
      });
    }

    if (is_admin) {
      return { ticket, is_creator: ticket.created_by === user_id, is_manager: true };
    }

    const is_creator = ticket.created_by === user_id;
    let is_manager = false;
    if (ticket.business_id) {
      const membership = await this.prisma.membership.findFirst({
        where: {
          business_id: ticket.business_id,
          user_id,
          role: { in: ['owner', 'staff'] },
          status: 'active',
        },
      });
      is_manager = Boolean(membership);
    }

    if (!is_creator && !is_manager) {
      throw new NotFoundException({
        code: 'TICKET_NOT_FOUND',
        message: 'Ticket not found.',
      });
    }

    return { ticket, is_creator, is_manager };
  }

  async add_message(ticket_id: string, user_id: string, is_admin: boolean, raw_body: unknown) {
    const body = parse_zod(ticket_message_create_schema, raw_body);
    const { ticket } = await this.load_accessible_ticket(ticket_id, user_id, is_admin);
    this.validate_ticket_s3_key(body.s3_key, ticket.business_id);

    const now = new Date();
    return run_in_tenant_tx(
      this.prisma,
      { business_id: ticket.business_id, user_id, is_admin },
      async (tx) => {
        const msg = await tx.ticketMessage.create({
          data: {
            id: new_uuidv7(),
            ticket_id: ticket.id,
            business_id: ticket.business_id,
            sender_id: user_id,
            body: body.body,
            s3_key: body.s3_key ?? null,
          },
        });

        await tx.ticket.update({
          where: { id: ticket.id },
          data: { last_activity_at: now },
        });

        await tx.outboxEvent.create({
          data: {
            id: new_uuidv7(),
            business_id: ticket.business_id,
            event_type: 'ticket.reply',
            payload: {
              ticket_id: ticket.id,
              message_id: msg.id,
              sender_id: user_id,
              created_by: ticket.created_by,
              business_id: ticket.business_id,
            },
          },
        });

        return msg;
      },
    );
  }

  async update_status(ticket_id: string, user_id: string, is_admin: boolean, raw_body: unknown) {
    const body = parse_zod(ticket_patch_schema, raw_body);
    const { ticket, is_creator, is_manager } = await this.load_accessible_ticket(
      ticket_id,
      user_id,
      is_admin,
    );

    const current = ticket.status as TicketStatus;
    const next = body.status;

    const allowed =
      (current === 'open' && next === 'acknowledged' && is_manager) ||
      ((current === 'open' || current === 'acknowledged') && next === 'resolved' && is_manager) ||
      (current === 'resolved' && next === 'closed' && (is_manager || is_creator)) ||
      (current === 'resolved' && next === 'open' && is_creator);

    if (!allowed) {
      throw new ConflictException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot transition ticket from ${current} to ${next}.`,
      });
    }

    const now = new Date();
    return run_in_tenant_tx(
      this.prisma,
      { business_id: ticket.business_id, user_id, is_admin },
      async (tx) => {
        const updated = await tx.ticket.update({
          where: { id: ticket.id },
          data: { status: next, last_activity_at: now },
        });

        await tx.outboxEvent.create({
          data: {
            id: new_uuidv7(),
            business_id: ticket.business_id,
            event_type: 'ticket.status_changed',
            payload: {
              ticket_id: ticket.id,
              from: current,
              to: next,
              created_by: ticket.created_by,
            },
          },
        });

        await write_audit(tx, {
          actor_id: user_id,
          business_id: ticket.business_id ?? undefined,
          action: 'ticket.status_change',
          entity_type: 'ticket',
          entity_id: ticket.id,
          changes: { from: current, to: next },
        });

        return updated;
      },
    );
  }
}
