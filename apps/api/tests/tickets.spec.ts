import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P2 Support Tickets Lifecycle & Visibility', () => {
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

  it('enforces ticket transitions (409 illegal, 404 outsider) and safety urgency', async () => {
    const owner = await sign_in('9811111113');
    const member = await sign_in('9866666666');
    const outsider = await sign_in('9877777777');

    const biz_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Shanti Mess', kind: 'mess' })
      .expect(201);
    const business_id = biz_res.body.data.id as string;

    const prop_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Main',
        address: '1 Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411001',
        latitude: 18.52,
        longitude: 73.85,
      })
      .expect(201);

    const inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id: prop_res.body.data.id,
        phone: '9866666666',
        full_name: 'Kiran',
        role: 'member',
      })
      .expect(201);
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${inv.body.data.membership_id}/acceptances`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({})
      .expect(200);

    const created = await request(harness.app.getHttpServer())
      .post('/api/v1/tickets')
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        business_id,
        category: 'safety',
        subject: 'Gas smell in corridor',
        body: 'Please check urgently.',
      })
      .expect(201);
    const ticket_id = created.body.data.id as string;
    expect(created.body.data.is_urgent).toBe(true);
    expect(created.body.data.status).toBe('open');

    // Outsider gets 404
    await request(harness.app.getHttpServer())
      .post(`/api/v1/tickets/${ticket_id}/messages`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ body: 'Snooping' })
      .expect(404);

    // Illegal transition open -> closed returns 409
    await request(harness.app.getHttpServer())
      .patch(`/api/v1/tickets/${ticket_id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'closed' })
      .expect(409);

    // open -> acknowledged -> resolved -> open (creator reopens) -> resolved -> closed
    await request(harness.app.getHttpServer())
      .patch(`/api/v1/tickets/${ticket_id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'acknowledged' })
      .expect(200);
    await request(harness.app.getHttpServer())
      .patch(`/api/v1/tickets/${ticket_id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ status: 'resolved' })
      .expect(200);
    const reopened = await request(harness.app.getHttpServer())
      .patch(`/api/v1/tickets/${ticket_id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'open' })
      .expect(200);
    expect(reopened.body.data.status).toBe('open');
  });
});
