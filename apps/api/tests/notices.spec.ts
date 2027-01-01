import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P2 Notices & Device Tokens', () => {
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
    return { token: res.body.data.access_token as string };
  }

  it('scopes notices to property members and upserts/clears device tokens', async () => {
    const owner = await sign_in('9811111114');
    const m1 = await sign_in('9888888881');
    const m2 = await sign_in('9888888882');

    const biz_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Multi Property Mess', kind: 'mess' })
      .expect(201);
    const business_id = biz_res.body.data.id as string;

    const p1 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Hostel A',
        address: '1 A Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411001',
        latitude: 18.5,
        longitude: 73.8,
      })
      .expect(201);
    const p2 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Hostel B',
        address: '2 B Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411002',
        latitude: 18.51,
        longitude: 73.81,
      })
      .expect(201);

    const inv1 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id: p1.body.data.id, phone: '9888888881', full_name: 'M1', role: 'member' })
      .expect(201);
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${inv1.body.data.membership_id}/acceptances`)
      .set('Authorization', `Bearer ${m1.token}`)
      .send({})
      .expect(200);

    const inv2 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id: p2.body.data.id, phone: '9888888882', full_name: 'M2', role: 'member' })
      .expect(201);
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${inv2.body.data.membership_id}/acceptances`)
      .set('Authorization', `Bearer ${m2.token}`)
      .send({})
      .expect(200);

    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/notices`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id: p1.body.data.id,
        title: 'Water Tank Cleaning',
        body: 'Sunday 9 AM to 11 AM',
      })
      .expect(201);

    const m1_list = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/notices`)
      .set('Authorization', `Bearer ${m1.token}`)
      .expect(200);
    expect(m1_list.body.data).toHaveLength(1);

    const m2_list = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/notices`)
      .set('Authorization', `Bearer ${m2.token}`)
      .expect(200);
    expect(m2_list.body.data).toHaveLength(0);

    // Register device token and clear on sign-out
    await request(harness.app.getHttpServer())
      .post('/api/v1/users/me/device-tokens')
      .set('Authorization', `Bearer ${m1.token}`)
      .send({ token: 'ExponentPushToken[test-token-12345]', platform: 'android' })
      .expect(200);

    await request(harness.app.getHttpServer())
      .delete('/api/v1/auth/sessions/current')
      .set('Authorization', `Bearer ${m1.token}`)
      .expect(204);

    const remaining = await harness.prisma.deviceToken.count({
      where: { token: 'ExponentPushToken[test-token-12345]' },
    });
    expect(remaining).toBe(0);
  });
});
