import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P1 Invites, Join Requests, Staff Guardrails & Last-Owner Protection', () => {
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

  async function sign_in(phone: string): Promise<{ token: string; user_id: string }> {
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

  it('runs invite acceptance, wrong-user guard, staff permission limits & last-owner protection', async () => {
    const owner = await sign_in('9811111111');
    const staff_user = await sign_in('9822222222');
    const outsider = await sign_in('9833333333');

    const biz = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Green Mess & PG', kind: 'both' })
      .expect(201);
    const business_id = biz.body.data.id as string;

    const prop = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Koramangala Block A',
        address: '12 Main Road, Koramangala',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560034',
        latitude: 12.9352,
        longitude: 77.6245,
      })
      .expect(201);
    const property_id = prop.body.data.id as string;

    // Staff cannot be invited with billing:write or reports:read
    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id,
        phone: '9822222222',
        full_name: 'Raju Cook',
        role: 'staff',
        permissions: ['billing:write'],
      })
      .expect(422);

    // Valid staff invite
    const inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id,
        phone: '9822222222',
        full_name: 'Raju Cook',
        role: 'staff',
        permissions: ['kitchen:read', 'delivery:write'],
      })
      .expect(201);
    const membership_id = inv.body.data.membership_id as string;
    expect(inv.body.data.invite_url).toBe(`messmate://invite/${membership_id}`);

    // Wrong user cannot accept
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${membership_id}/acceptances`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({})
      .expect(403);

    // Invited user accepts -> active
    const accepted = await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${membership_id}/acceptances`)
      .set('Authorization', `Bearer ${staff_user.token}`)
      .send({})
      .expect(200);
    expect(accepted.body.data.status).toBe('active');

    // Duplicate accept -> 409
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${membership_id}/acceptances`)
      .set('Authorization', `Bearer ${staff_user.token}`)
      .send({})
      .expect(409);

    // Staff without members:write cannot invite others
    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${staff_user.token}`)
      .send({
        property_id,
        phone: '9844444444',
        full_name: 'Another Member',
        role: 'member',
      })
      .expect(403);

    // Cannot remove last active owner
    const me_owner = await request(harness.app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${owner.token}`)
      .expect(200);
    const owner_membership_id = me_owner.body.data.memberships[0].id as string;

    const last_owner_res = await request(harness.app.getHttpServer())
      .patch(`/api/v1/businesses/${business_id}/memberships/${owner_membership_id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'left' })
      .expect(409);
    expect(last_owner_res.body.error.code).toBe('LAST_OWNER_PROTECTED');
  });
});
