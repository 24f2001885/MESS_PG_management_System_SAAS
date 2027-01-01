import request from 'supertest';
import { KitchenService } from '../src/modules/meals/kitchen.service';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P2 Kitchen Counts & Deliveries', () => {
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

  it('computes kitchen counts, handles closures, and generates idempotent deliveries without money fields', async () => {
    const owner = await sign_in('9811111112');
    const staff = await sign_in('9833333333');
    const m1 = await sign_in('9844444444');
    const m2 = await sign_in('9855555555');

    const biz_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Sai Tiffins', kind: 'mess' })
      .expect(201);
    const business_id = biz_res.body.data.id as string;

    const prop_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Baner',
        address: '22 High Street',
        city: 'Pune',
        state: 'MH',
        pincode: '411045',
        latitude: 18.559,
        longitude: 73.7868,
      })
      .expect(201);
    const property_id = prop_res.body.data.id as string;

    // Staff with kitchen:read and delivery:write
    const staff_inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        property_id,
        phone: '9833333333',
        full_name: 'Cook',
        role: 'staff',
        permissions: ['kitchen:read', 'delivery:write'],
      })
      .expect(201);
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${staff_inv.body.data.membership_id}/acceptances`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({})
      .expect(200);

    const plan = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/meal-plans`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Lunch Plan',
        meal_types: ['lunch'],
        monthly_price_paise: 250000,
        skip_credit_paise: 5000,
        extra_price_paise: 7000,
      })
      .expect(201);

    const m1_inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id, phone: '9844444444', full_name: 'Amit', role: 'member' })
      .expect(201);
    const mid1 = m1_inv.body.data.membership_id as string;
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${mid1}/acceptances`)
      .set('Authorization', `Bearer ${m1.token}`)
      .send({})
      .expect(200);

    const m2_inv = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id, phone: '9855555555', full_name: 'Neha', role: 'member' })
      .expect(201);
    const mid2 = m2_inv.body.data.membership_id as string;
    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${mid2}/acceptances`)
      .set('Authorization', `Bearer ${m2.token}`)
      .send({})
      .expect(200);

    await harness.prisma.membership.update({
      where: { id: mid1 },
      data: { delivery_address: 'Room 101' },
    });
    await harness.prisma.membership.update({
      where: { id: mid2 },
      data: { delivery_address: 'Room 102' },
    });

    for (const mid of [mid1, mid2]) {
      await request(harness.app.getHttpServer())
        .post(`/api/v1/businesses/${business_id}/plan-subscriptions`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ membership_id: mid, meal_plan_id: plan.body.data.id, starts_on: '2027-01-01' })
        .expect(201);
    }

    // m2 skips lunch; m1 orders 1 extra
    await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${mid2}/meal-skips`)
      .set('Authorization', `Bearer ${m2.token}`)
      .send({ dates: ['2027-03-10'], meal_types: ['lunch'] })
      .expect(201);

    await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${mid1}/extra-orders`)
      .set('Authorization', `Bearer ${m1.token}`)
      .send({ meal_date: '2027-03-10', meal_type: 'lunch', quantity: 1 })
      .expect(201);

    const counts = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/kitchen-counts`)
      .query({ property_id, date: '2027-03-10', meal_type: 'lunch' })
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(200);
    expect(counts.body.data).toEqual({ regular: 2, skipped: 1, extra: 1, total: 2 });

    // Deliveries: only m1 (m2 skipped); repeat call adds no duplicate rows
    const kitchen_service = harness.app.get(KitchenService);
    const created_again = await kitchen_service.ensure_deliveries(
      business_id,
      property_id,
      '2027-03-10',
      'lunch',
    );
    expect(created_again).toBe(1);
    expect(
      await kitchen_service.ensure_deliveries(business_id, property_id, '2027-03-10', 'lunch'),
    ).toBe(0);

    const deliveries = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/deliveries`)
      .query({ property_id, date: '2027-03-10', meal_type: 'lunch' })
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(200);
    expect(deliveries.body.data).toHaveLength(1);
    expect(deliveries.body.data[0].delivery_address).toBe('Room 101');
    expect(deliveries.body.data[0].monthly_price_paise).toBeUndefined();

    await request(harness.app.getHttpServer())
      .patch(`/api/v1/businesses/${business_id}/deliveries/${deliveries.body.data[0].id}`)
      .set('Authorization', `Bearer ${staff.token}`)
      .send({ delivered: true })
      .expect(200);

    // Closure resets kitchen count to 0
    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/meal-closures`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id, closed_on: '2027-03-10', meal_type: 'lunch', reason: 'Holi' })
      .expect(201);

    const closed_counts = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/kitchen-counts`)
      .query({ property_id, date: '2027-03-10', meal_type: 'lunch' })
      .set('Authorization', `Bearer ${staff.token}`)
      .expect(200);
    expect(closed_counts.body.data).toEqual({ regular: 0, skipped: 0, extra: 0, total: 0 });
  });
});
