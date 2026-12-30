import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P1 PostgreSQL RLS & Cross-Tenant Isolation', () => {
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

  async function sign_in(phone: string): Promise<string> {
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone })
      .expect(200);
    const code = harness.otp.get_last_code(`+91${phone}`)!;
    const res = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/sessions')
      .send({ phone, code })
      .expect(201);
    return res.body.data.access_token as string;
  }

  it('enforces RLS as messmate_app and returns 404 for cross-tenant HTTP reads', async () => {
    const token_a = await sign_in('9800000001');
    const token_b = await sign_in('9800000002');

    const biz_a_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${token_a}`)
      .send({ name: 'Annapurna Mess', kind: 'mess' })
      .expect(201);
    const biz_a_id = biz_a_res.body.data.id as string;

    const biz_b_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${token_b}`)
      .send({ name: 'Sai PG', kind: 'pg' })
      .expect(201);
    const biz_b_id = biz_b_res.body.data.id as string;

    // Owner A exists with property_id = null before creating a property
    const me_a = await request(harness.app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${token_a}`)
      .expect(200);
    expect(me_a.body.data.memberships[0]).toMatchObject({
      business_id: biz_a_id,
      property_id: null,
      role: 'owner',
      status: 'active',
    });

    // Cross-tenant HTTP read returns 404 (not 403)
    await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${biz_b_id}`)
      .set('Authorization', `Bearer ${token_a}`)
      .expect(404);

    // Direct PostgreSQL RLS test as non-superuser role messmate_app
    const visible_for_a = await harness.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE messmate_app');
      await tx.$executeRaw`SELECT set_config('app.business_id', ${biz_a_id}, true)`;
      await tx.$executeRaw`SELECT set_config('app.user_id', '', true)`;
      await tx.$executeRaw`SELECT set_config('app.is_admin', 'false', true)`;
      return tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM businesses`;
    });

    expect(visible_for_a.map((r) => r.id)).toEqual([biz_a_id]);
  });
});
