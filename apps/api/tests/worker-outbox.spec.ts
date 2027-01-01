import type { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { FakePushProvider, type PushProvider } from '../src/common/providers/push.provider';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

interface OutboxModule {
  process_outbox_batch: (
    prisma: PrismaClient,
    push_provider: PushProvider,
    now?: Date,
    batch_size?: number,
  ) => Promise<number>;
}

interface JobsModule {
  ticket_autoclose_job: (prisma: PrismaClient, now?: Date) => Promise<number>;
}

describe('P2 Worker Outbox, Push Dedupe & Scheduled Jobs', () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await create_test_harness();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  beforeEach(async () => {
    await reset_test_state(harness);
  });

  async function sign_in(phone: string) {
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone })
      .expect(200);
    const code = harness.otp.get_last_code(`+91${phone}`)!;
    const res = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/sessions')
      .send({ phone, code })
      .expect(201);
    return {
      token: res.body.data.access_token as string,
      user_id: res.body.data.user.id as string,
    };
  }

  it('delivers outbox once across concurrent workers, removes dead tokens, and auto-closes resolved tickets', async () => {
    const owner = await sign_in('9811111115');
    const member = await sign_in('9899999991');

    const biz_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Worker Mess', kind: 'mess' })
      .expect(201);
    const business_id = biz_res.body.data.id as string;

    const prop_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Hostel',
        address: '9 Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411001',
        latitude: 18.5,
        longitude: 73.8,
      })
      .expect(201);

    const inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id: prop_res.body.data.id,
        phone: '9899999991',
        full_name: 'Vikram',
        role: 'member',
      })
      .expect(201);
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${inv.body.data.membership_id}/acceptances`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({})
      .expect(200);

    // Register one live token and one unregistered token
    await request(harness.app.getHttpServer())
      .post('/api/v1/users/me/device-tokens')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ token: 'ExponentPushToken[live-token-111]', platform: 'android' })
      .expect(200);
    await request(harness.app.getHttpServer())
      .post('/api/v1/users/me/device-tokens')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ token: 'ExponentPushToken[dead-token-222]', platform: 'ios' })
      .expect(200);

    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/notices`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id: prop_res.body.data.id,
        title: 'Menu Updated',
        body: 'Paneer tonight',
      })
      .expect(201);

    const fake_push = new FakePushProvider();
    fake_push.mark_unregistered('ExponentPushToken[dead-token-222]');

    const outbox_path = '../../worker/dist/processors/outbox.processor.js';
    const jobs_path = '../../worker/dist/schedules/p2-jobs.js';
    const { process_outbox_batch } = (await import(outbox_path)) as OutboxModule;
    const { ticket_autoclose_job } = (await import(jobs_path)) as JobsModule;

    // Run two concurrent outbox processors
    const [c1, c2] = await Promise.all([
      process_outbox_batch(harness.prisma, fake_push),
      process_outbox_batch(harness.prisma, fake_push),
    ]);
    expect(c1 + c2).toBe(1);
    expect(fake_push.sent_messages).toHaveLength(1);
    expect(fake_push.sent_messages[0]!.data).toMatchObject({ screen: 'notice' });

    // Dead token was removed
    expect(
      await harness.prisma.deviceToken.findUnique({
        where: { token: 'ExponentPushToken[dead-token-222]' },
      }),
    ).toBeNull();

    // Ticket auto-close after 7 quiet days
    const ticket_res = await request(harness.app.getHttpServer())
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ business_id, category: 'food', subject: 'Salt high', body: 'Less salt please' })
      .expect(201);

    await request(harness.app.getHttpServer())
      .patch(`/api/v1/tickets/${ticket_res.body.data.id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'resolved' })
      .expect(200);

    const future_now = new Date(Date.now() + 8 * 86_400_000);
    const closed = await ticket_autoclose_job(harness.prisma, future_now);
    expect(closed).toBe(1);
    expect(await ticket_autoclose_job(harness.prisma, future_now)).toBe(0);
  });
});
