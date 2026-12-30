import { PrismaClient } from '@prisma/client';
import { phone_schema } from '@messmate/shared/schemas/p1';
import { write_audit } from '../common/audit/audit.service';

async function main(): Promise<void> {
  const raw_phone = process.argv[2];
  if (!raw_phone) {
    process.stderr.write('Usage: make-admin <phone>\n');
    process.exit(1);
  }

  const parsed = phone_schema.safeParse(raw_phone);
  if (!parsed.success) {
    process.stderr.write(`Invalid phone number: ${raw_phone}\n`);
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { phone: parsed.data } });
    if (!user) {
      process.stderr.write(`User not found for phone ending ${parsed.data.slice(-4)}\n`);
      process.exit(1);
    }

    if (!user.is_platform_admin) {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { is_platform_admin: true },
        });
        await write_audit(tx, {
          actor_id: user.id,
          action: 'admin.grant',
          entity_type: 'user',
          entity_id: user.id,
          changes: { phone: parsed.data },
        });
      });
    }

    process.stdout.write(`Platform admin enabled for user ${user.id}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const msg = error instanceof Error ? error.message : 'make_admin_failed';
  process.stderr.write(`${msg}\n`);
  process.exit(1);
});
