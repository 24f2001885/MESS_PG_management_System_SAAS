import { PrismaClient } from '@prisma/client';
import { write_audit } from '../common/audit/audit.service';
import { hash_password, new_uuidv7 } from '../common/security/crypto.util';

export const DEMO_ADMIN_PHONES = ['+916394843151', '+917987491495'] as const;
export const DEMO_ADMIN_PHONE = DEMO_ADMIN_PHONES[0];
export const DEMO_ADMIN_PASSWORD = 'demo@123';
const DEMO_ADMIN_NAME = 'Platform Admin';

/**
 * Idempotently seeds demo Platform Admin accounts in non-production
 * environments. Never seeds in production.
 */
export async function seed_demo_admin(prisma: PrismaClient): Promise<boolean> {
  if (process.env.NODE_ENV === 'production') {
    return false;
  }

  const password_hash = await hash_password(DEMO_ADMIN_PASSWORD);

  await prisma.$transaction(async (tx) => {
    for (const phone of DEMO_ADMIN_PHONES) {
      const existing = await tx.user.findUnique({
        where: { phone },
      });

      if (existing) {
        await tx.user.update({
          where: { id: existing.id },
          data: {
            full_name: existing.full_name ?? DEMO_ADMIN_NAME,
            is_platform_admin: true,
            password_hash,
            deleted_at: null,
          },
        });

        if (!existing.is_platform_admin || !existing.password_hash) {
          await write_audit(tx, {
            actor_id: existing.id,
            action: 'admin.seed_demo',
            entity_type: 'user',
            entity_id: existing.id,
            changes: { phone },
          });
        }
        continue;
      }

      const user_id = new_uuidv7();
      await tx.user.create({
        data: {
          id: user_id,
          phone,
          full_name: DEMO_ADMIN_NAME,
          language: 'en',
          is_platform_admin: true,
          password_hash,
        },
      });

      await write_audit(tx, {
        actor_id: user_id,
        action: 'admin.seed_demo',
        entity_type: 'user',
        entity_id: user_id,
        changes: { phone },
      });
    }
  });

  return true;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    process.stdout.write('Skipping demo admin seed in production.\n');
    return;
  }

  const prisma = new PrismaClient();
  try {
    await seed_demo_admin(prisma);
    process.stdout.write(
      `Seeded non-production demo Platform Admins (${DEMO_ADMIN_PHONES.join(', ')}).\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const msg = error instanceof Error ? error.message : 'seed_failed';
    process.stderr.write(`${msg}\n`);
    process.exit(1);
  });
}
