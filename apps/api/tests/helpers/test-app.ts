import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { FakeOtpProvider, OtpProvider } from '../../src/common/providers/otp.provider';
import { PrismaService } from '../../src/database/prisma.service';
import { ValkeyService } from '../../src/database/valkey.service';
import { configure_app } from '../../src/main';

export interface TestHarness {
  app: INestApplication;
  prisma: PrismaService;
  valkey: ValkeyService;
  otp: FakeOtpProvider;
}

export async function create_test_harness(): Promise<TestHarness> {
  process.env.NODE_ENV = 'test';
  process.env.OTP_PROVIDER = 'fake';
  process.env.STORAGE_PROVIDER = 'local';
  process.env.CORS_ORIGINS = 'http://localhost:3000';

  const fake_otp = new FakeOtpProvider();
  const module_ref = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(OtpProvider)
    .useValue(fake_otp)
    .compile();

  const app = module_ref.createNestApplication();
  configure_app(app, ['http://localhost:3000']);
  await app.init();

  const prisma = module_ref.get(PrismaService);
  const valkey = module_ref.get(ValkeyService);

  return { app, prisma, valkey, otp: fake_otp };
}

export async function reset_test_state(harness: TestHarness): Promise<void> {
  await harness.prisma.$executeRawUnsafe(
    'TRUNCATE TABLE outbox_events, notifications, notices, ticket_messages, tickets, deliveries, extra_orders, meal_closures, meal_skips, menus, meal_cutoffs, plan_subscriptions, meal_plans, audit_logs, import_rows, import_jobs, memberships, properties, businesses, consents, device_tokens, sessions, otp_requests, users CASCADE',
  );
  const client = await harness.valkey.get_connected_client();
  await client.flushdb();
}
