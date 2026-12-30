import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  business_create_schema,
  business_update_schema,
  property_create_schema,
} from '@messmate/shared/schemas/p1';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod, today_ist_date } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

export interface PropertyDto {
  id: string;
  business_id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class BusinessesService {
  constructor(private readonly prisma: PrismaService) {}

  async create_business(user_id: string, raw_body: unknown) {
    const body = parse_zod(business_create_schema, raw_body);
    const business_id = new_uuidv7();
    const membership_id = new_uuidv7();

    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      const business = await tx.business.create({
        data: {
          id: business_id,
          owner_id: user_id,
          name: body.name,
          kind: body.kind,
          verification_status: 'pending',
        },
      });

      await tx.membership.create({
        data: {
          id: membership_id,
          business_id,
          property_id: null,
          user_id,
          role: 'owner',
          permissions: [],
          status: 'active',
          joined_on: today_ist_date(),
        },
      });

      await write_audit(tx, {
        actor_id: user_id,
        business_id,
        action: 'business.create',
        entity_type: 'business',
        entity_id: business_id,
        changes: { name: body.name, kind: body.kind },
      });

      return business;
    });
  }

  async get_business(business_id: string, user_id: string) {
    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      const business = await tx.business.findUnique({ where: { id: business_id } });
      if (!business) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Business not found.' });
      }
      return business;
    });
  }

  async update_business(business_id: string, user_id: string, role: string, raw_body: unknown) {
    if (role !== 'owner') {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'Only the business owner can update business settings.',
      });
    }
    const body = parse_zod(business_update_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      const updated = await tx.business.update({
        where: { id: business_id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.upi_id !== undefined ? { upi_id: body.upi_id } : {}),
        },
      });

      await write_audit(tx, {
        actor_id: user_id,
        business_id,
        action: 'business.update',
        entity_type: 'business',
        entity_id: business_id,
        changes: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.upi_id !== undefined ? { upi_id_updated: true } : {}),
        },
      });

      return updated;
    });
  }

  async list_properties(business_id: string, user_id: string): Promise<PropertyDto[]> {
    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      return tx.$queryRaw<PropertyDto[]>`
        SELECT
          id,
          business_id,
          name,
          address,
          city,
          state,
          pincode,
          ST_Y(location::geometry) AS latitude,
          ST_X(location::geometry) AS longitude,
          created_at,
          updated_at
        FROM properties
        WHERE business_id = ${business_id}::uuid
        ORDER BY created_at ASC
      `;
    });
  }

  async create_property(
    business_id: string,
    user_id: string,
    raw_body: unknown,
  ): Promise<PropertyDto> {
    const body = parse_zod(property_create_schema, raw_body);
    const property_id = new_uuidv7();

    return run_in_tenant_tx(this.prisma, { business_id, user_id }, async (tx) => {
      const rows = await tx.$queryRaw<PropertyDto[]>`
        INSERT INTO properties (id, business_id, name, address, city, state, pincode, location)
        VALUES (
          ${property_id}::uuid,
          ${business_id}::uuid,
          ${body.name},
          ${body.address},
          ${body.city},
          ${body.state},
          ${body.pincode},
          ST_SetSRID(ST_MakePoint(${body.longitude}, ${body.latitude}), 4326)::geography
        )
        RETURNING
          id,
          business_id,
          name,
          address,
          city,
          state,
          pincode,
          ST_Y(location::geometry) AS latitude,
          ST_X(location::geometry) AS longitude,
          created_at,
          updated_at
      `;

      await write_audit(tx, {
        actor_id: user_id,
        business_id,
        action: 'property.create',
        entity_type: 'property',
        entity_id: property_id,
        changes: { name: body.name, city: body.city, pincode: body.pincode },
      });

      return rows[0]!;
    });
  }
}
