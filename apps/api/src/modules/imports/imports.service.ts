import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { csv_import_row_schema } from '@messmate/shared/schemas/p1';
import type { Prisma } from '@prisma/client';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { write_audit } from '../../common/audit/audit.service';
import { run_in_tenant_tx } from '../../common/guards/membership.guard';
import { assert_safe_storage_key, StorageProvider } from '../../common/providers/storage.provider';
import { new_uuidv7 } from '../../common/security/crypto.util';
import { parse_zod } from '../../common/validation/zod.util';
import { PrismaService } from '../../database/prisma.service';

const MAX_IMPORT_ROWS = 500;
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

const create_import_job_schema = z.object({
  source: z.enum(['csv', 'photo', 'assisted']),
  s3_key: z.string().min(1).optional(),
  csv_content: z.string().min(1).optional(),
});

const patch_import_row_schema = z.object({
  parsed_data: z.object({
    full_name: z.string().trim().min(2).max(100),
    phone: z.string(),
    joined_on: z.string(),
    opening_due_rupees: z.union([z.string(), z.number()]).default('0'),
  }),
  status: z.enum(['approved', 'rejected']),
});

const approve_import_schema = z.object({
  property_id: z.string().uuid().optional(),
});

export function neutralize_csv_cell(value: unknown): string {
  const text = String(value ?? '').trim();
  if (FORMULA_PREFIX.test(text)) {
    return `'${text}`;
  }
  return text;
}

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage_provider: StorageProvider,
  ) {}

  async create_import_job(business_id: string, actor_id: string, raw_body: unknown) {
    const body = parse_zod(create_import_job_schema, raw_body);
    if (body.source !== 'csv') {
      return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
        return tx.importJob.create({
          data: {
            id: new_uuidv7(),
            business_id,
            source: body.source,
            s3_key: body.s3_key ?? null,
            status: 'queued',
          },
        });
      });
    }

    let csv_text = body.csv_content;
    if (!csv_text && body.s3_key) {
      assert_safe_storage_key(body.s3_key);
      if (!body.s3_key.startsWith(`businesses/${business_id}/imports/`)) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import file not found.' });
      }
      const buf = await this.storage_provider.read_object(body.s3_key);
      csv_text = buf.toString('utf8');
    }

    if (!csv_text) {
      throw new BadRequestException({
        code: 'IMPORT_SOURCE_REQUIRED',
        message: 'Provide s3_key or csv_content for CSV import.',
      });
    }

    let records: Record<string, unknown>[];
    try {
      records = parse(csv_text, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, unknown>[];
    } catch {
      throw new UnprocessableEntityException({
        code: 'INVALID_CSV',
        message: 'Could not parse CSV file.',
      });
    }

    if (records.length === 0) {
      throw new UnprocessableEntityException({
        code: 'EMPTY_CSV',
        message: 'CSV contains no data rows.',
      });
    }
    if (records.length > MAX_IMPORT_ROWS) {
      throw new UnprocessableEntityException({
        code: 'IMPORT_ROW_LIMIT',
        message: `CSV import is limited to ${MAX_IMPORT_ROWS} rows per job.`,
      });
    }

    const job_id = new_uuidv7();
    const seen_phones = new Set<string>();

    const prepared_rows = records.map((raw_row) => {
      const safe_raw = {
        full_name: neutralize_csv_cell(raw_row.full_name),
        phone: neutralize_csv_cell(raw_row.phone),
        joined_on: neutralize_csv_cell(raw_row.joined_on),
        opening_due_rupees: neutralize_csv_cell(raw_row.opening_due_rupees ?? '0'),
      };

      const parsed = csv_import_row_schema.safeParse(safe_raw);
      if (!parsed.success) {
        return {
          id: new_uuidv7(),
          import_job_id: job_id,
          business_id,
          raw_data: safe_raw as Prisma.InputJsonValue,
          parsed_data: null,
          status: 'pending',
          error: parsed.error.issues[0]?.message ?? 'Invalid row',
        };
      }

      if (seen_phones.has(parsed.data.phone)) {
        return {
          id: new_uuidv7(),
          import_job_id: job_id,
          business_id,
          raw_data: safe_raw as Prisma.InputJsonValue,
          parsed_data: parsed.data as unknown as Prisma.InputJsonValue,
          status: 'pending',
          error: 'Duplicate phone number in CSV.',
        };
      }
      seen_phones.add(parsed.data.phone);

      return {
        id: new_uuidv7(),
        import_job_id: job_id,
        business_id,
        raw_data: safe_raw as Prisma.InputJsonValue,
        parsed_data: parsed.data as unknown as Prisma.InputJsonValue,
        status: 'approved',
        error: null,
      };
    });

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const job = await tx.importJob.create({
        data: {
          id: job_id,
          business_id,
          source: 'csv',
          s3_key: body.s3_key ?? null,
          status: 'awaiting_owner',
        },
      });

      for (const row of prepared_rows) {
        await tx.importRow.create({
          data: {
            id: row.id,
            import_job_id: row.import_job_id,
            business_id: row.business_id,
            raw_data: row.raw_data,
            parsed_data: row.parsed_data ?? undefined,
            status: row.status,
            error: row.error,
          },
        });
      }

      await write_audit(tx, {
        actor_id,
        business_id,
        action: 'import.create',
        entity_type: 'import_job',
        entity_id: job_id,
        changes: { row_count: prepared_rows.length },
      });

      return job;
    });
  }

  async get_import_job(business_id: string, job_id: string, actor_id: string) {
    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const job = await tx.importJob.findFirst({
        where: { id: job_id, business_id },
        include: { rows: { orderBy: { created_at: 'asc' } } },
      });
      if (!job) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import job not found.' });
      }
      const { rows, ...job_only } = job;
      return { job: job_only, rows };
    });
  }

  async update_import_row(
    business_id: string,
    job_id: string,
    row_id: string,
    actor_id: string,
    raw_body: unknown,
  ) {
    const body = parse_zod(patch_import_row_schema, raw_body);

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const row = await tx.importRow.findFirst({
        where: { id: row_id, import_job_id: job_id, business_id },
      });
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import row not found.' });
      }

      if (body.status === 'rejected') {
        return tx.importRow.update({
          where: { id: row_id },
          data: { status: 'rejected', error: null },
        });
      }

      const safe_input = {
        full_name: neutralize_csv_cell(body.parsed_data.full_name),
        phone: neutralize_csv_cell(body.parsed_data.phone),
        joined_on: neutralize_csv_cell(body.parsed_data.joined_on),
        opening_due_rupees: neutralize_csv_cell(body.parsed_data.opening_due_rupees),
      };
      const validated = parse_zod(csv_import_row_schema, safe_input);

      return tx.importRow.update({
        where: { id: row_id },
        data: {
          parsed_data: validated as unknown as Prisma.InputJsonValue,
          status: 'approved',
          error: null,
        },
      });
    });
  }

  async approve_import_job(
    business_id: string,
    job_id: string,
    actor_id: string,
    raw_body: unknown,
  ): Promise<{ imported_count: number }> {
    const body = parse_zod(approve_import_schema, raw_body ?? {});

    return run_in_tenant_tx(this.prisma, { business_id, user_id: actor_id }, async (tx) => {
      const job = await tx.importJob.findFirst({
        where: { id: job_id, business_id },
        include: { rows: { orderBy: { created_at: 'asc' } } },
      });
      if (!job) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Import job not found.' });
      }

      if (job.status === 'imported') {
        const already_imported = job.rows.filter((r) => r.status === 'imported').length;
        return { imported_count: already_imported };
      }

      const pending_errors = job.rows.filter((r) => r.status === 'pending');
      if (pending_errors.length > 0) {
        throw new UnprocessableEntityException({
          code: 'IMPORT_HAS_PENDING_ROWS',
          message: 'Resolve or reject all pending rows before approving.',
          details: pending_errors.map((r) => ({ row_id: r.id, error: r.error })),
        });
      }

      const target_property = body.property_id
        ? await tx.property.findFirst({ where: { id: body.property_id, business_id } })
        : await tx.property.findFirst({ where: { business_id }, orderBy: { created_at: 'asc' } });

      if (!target_property) {
        throw new UnprocessableEntityException({
          code: 'PROPERTY_REQUIRED',
          message: 'Add a property before approving member imports.',
        });
      }

      let imported_count = 0;
      for (const row of job.rows) {
        if (row.status !== 'approved' || !row.parsed_data) {
          continue;
        }
        const parsed = row.parsed_data as {
          full_name: string;
          phone: string;
          joined_on: string;
          opening_due_paise: string;
        };

        let user = await tx.user.findUnique({ where: { phone: parsed.phone } });
        if (!user) {
          user = await tx.user.create({
            data: {
              id: new_uuidv7(),
              phone: parsed.phone,
              full_name: parsed.full_name,
              language: 'en',
            },
          });
        }

        const existing_membership = await tx.membership.findFirst({
          where: {
            property_id: target_property.id,
            user_id: user.id,
            role: 'member',
          },
        });

        if (!existing_membership) {
          await tx.membership.create({
            data: {
              id: new_uuidv7(),
              business_id,
              property_id: target_property.id,
              user_id: user.id,
              role: 'member',
              permissions: [],
              status: 'active',
              joined_on: new Date(`${parsed.joined_on}T00:00:00.000Z`),
            },
          });
        } else if (existing_membership.status !== 'active') {
          await tx.membership.update({
            where: { id: existing_membership.id },
            data: { status: 'active' },
          });
        }

        // Preserve parsed_data (including opening_due_paise) for P3 ledger opening entries.
        await tx.importRow.update({
          where: { id: row.id },
          data: { status: 'imported' },
        });
        imported_count += 1;
      }

      await tx.importJob.update({
        where: { id: job_id },
        data: { status: 'imported' },
      });

      await write_audit(tx, {
        actor_id,
        business_id,
        action: 'import.approve',
        entity_type: 'import_job',
        entity_id: job_id,
        changes: { imported_count },
      });

      return { imported_count };
    });
  }
}
