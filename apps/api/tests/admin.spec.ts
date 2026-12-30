import request from 'supertest';
import { DEMO_ADMIN_PASSWORD, DEMO_ADMIN_PHONES, seed_demo_admin } from '../src/cli/seed';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P1 Platform Admin Verification, Phone Change & Audit Logs', () => {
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
      refresh_token: res.body.data.refresh_token as string,
      user_id: res.body.data.user.id as string,
    };
  }

  it('blocks non-admins with 403, verifies businesses, changes phone with session revocation & masks audit logs', async () => {
    const owner = await sign_in('9877777771');
    const admin = await sign_in('9877777772');

    // Promote admin user directly in DB (same as CLI make-admin)
    await harness.prisma.user.update({
      where: { id: admin.user_id },
      data: { is_platform_admin: true },
    });

    const biz = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Shanti PG', kind: 'pg' })
      .expect(201);
    const business_id = biz.body.data.id as string;

    // Non-admin receives 403 on admin routes
    await request(harness.app.getHttpServer())
      .get('/api/v1/admin/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(403);

    // Admin verifies business
    const verified = await request(harness.app.getHttpServer())
      .patch(`/api/v1/admin/businesses/${business_id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ verification_status: 'verified', reason: 'GST and address verified' })
      .expect(200);
    expect(verified.body.data.verification_status).toBe('verified');

    // Admin changes owner phone -> revokes owner sessions
    const changed = await request(harness.app.getHttpServer())
      .patch(`/api/v1/admin/users/${owner.user_id}/phone`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ phone: '9877777779', reason: 'User lost old SIM, verified ID' })
      .expect(200);
    expect(changed.body.data.phone).toBe('+919877777779');

    // Old refresh token is now revoked
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/token-refreshes')
      .send({ refresh_token: owner.refresh_token })
      .expect(401);

    // Audit log masks phone numbers (no full +919877777779 leaked)
    const logs = await request(harness.app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const phone_entry = (
      logs.body.data as Array<{ action: string; changes: Record<string, unknown> }>
    ).find((entry) => entry.action === 'admin.user.phone_change');
    expect(phone_entry).toBeDefined();
    expect(phone_entry!.changes.new_phone).toBe('***7779');
  });

  it('seeds demo platform admin idempotently and allows password login in non-production', async () => {
    const first_run = await seed_demo_admin(harness.prisma);
    const second_run = await seed_demo_admin(harness.prisma);
    expect(first_run).toBe(true);
    expect(second_run).toBe(true);

    for (const phone of DEMO_ADMIN_PHONES) {
      const login = await request(harness.app.getHttpServer())
        .post('/api/v1/auth/password-sessions')
        .send({
          phone,
          password: DEMO_ADMIN_PASSWORD,
        });

      expect([200, 201]).toContain(login.status);
      expect(login.body.data.user.is_platform_admin).toBe(true);
      const access_token = login.body.data.access_token as string;
      expect(access_token).toBeTruthy();

      await request(harness.app.getHttpServer())
        .get('/api/v1/admin/businesses')
        .set('Authorization', `Bearer ${access_token}`)
        .expect(200);
    }
  });
});
