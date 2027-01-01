import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { FakeOtpProvider, OtpProvider } from '../src/common/providers/otp.provider';
import { PrismaService } from '../src/database/prisma.service';
import { configure_app } from '../src/main';
import { ClockService } from '../src/modules/meals/meals.service';
import { reset_test_state, type TestHarness } from './helpers/test-app';
import { ValkeyService } from '../src/database/valkey.service';

describe('P2 Meals, Cutoffs, Skips & Extra Orders', () => {
  let harness: TestHarness;
  let fake_now = new Date('2027-01-31T15:00:00.000Z'); // 20:30 IST on 2027-01-31

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.OTP_PROVIDER = 'fake';
    process.env.STORAGE_PROVIDER = 'local';
    const fake_otp = new FakeOtpProvider();

    const module_ref = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OtpProvider)
      .useValue(fake_otp)
      .overrideProvider(ClockService)
      .useValue({ now: () => fake_now })
      .compile();

    const app = module_ref.createNestApplication();
    configure_app(app, ['http://localhost:3000']);
    await app.init();

    harness = {
      app,
      prisma: module_ref.get(PrismaService),
      valkey: module_ref.get(ValkeyService),
      otp: fake_otp,
    };
  });

  afterAll(async () => {
    await harness.app.close();
  });

  beforeEach(async () => {
    fake_now = new Date('2027-01-31T15:00:00.000Z');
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

  it('enforces IST cutoff (1s before, at, after), day_offset -1, month boundary, re-skip & extra orders', async () => {
    const owner = await sign_in('9811111111');
    const member = await sign_in('9822222222');

    const biz_res = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Annapurna Mess', kind: 'mess' })
      .expect(201);
    const business_id = biz_res.body.data.id as string;

    const prop_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Kothrud',
        address: '10 MG Road',
        city: 'Pune',
        state: 'MH',
        pincode: '411038',
        latitude: 18.5074,
        longitude: 73.8077,
      })
      .expect(201);
    const property_id = prop_res.body.data.id as string;

    const inv_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ property_id, phone: '9822222222', full_name: 'Rohan', role: 'member' })
      .expect(201);
    const membership_id = inv_res.body.data.membership_id as string;

    await request(harness.app.getHttpServer())
      .post(`/api/v1/invites/${membership_id}/acceptances`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({})
      .expect(200);

    const plan_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/meal-plans`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        name: 'Full Meal',
        meal_types: ['breakfast', 'lunch'],
        monthly_price_paise: 300000,
        skip_credit_paise: 4000,
        min_skip_days: 1,
        extra_price_paise: 6500,
      })
      .expect(201);
    const meal_plan_id = plan_res.body.data.id as string;

    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/plan-subscriptions`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ membership_id, meal_plan_id, starts_on: '2027-01-01' })
      .expect(201);

    // Breakfast cutoff: 21:00 IST on previous day (day_offset -1) => 15:30 UTC on Jan 31 for Feb 1
    await request(harness.app.getHttpServer())
      .put(`/api/v1/businesses/${business_id}/properties/${property_id}/meal-cutoffs`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        cutoffs: [
          { meal_type: 'breakfast', cutoff_time: '21:00', day_offset: -1 },
          { meal_type: 'lunch', cutoff_time: '10:00', day_offset: 0 },
        ],
      })
      .expect(200);

    // 1 second before breakfast cutoff (20:59:59 IST on 2027-01-31) -> accepted
    fake_now = new Date('2027-01-31T15:29:59.000Z');
    const skip1 = await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/meal-skips`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ dates: ['2027-02-01'], meal_types: ['breakfast'] })
      .expect(201);
    expect(skip1.body.data.accepted).toHaveLength(1);
    const skip_id = skip1.body.data.accepted[0].id as string;

    // Duplicate skip -> ALREADY_SKIPPED
    const dup = await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/meal-skips`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ dates: ['2027-02-01'], meal_types: ['breakfast'] })
      .expect(201);
    expect(dup.body.data.rejected[0].code).toBe('ALREADY_SKIPPED');

    // Cancel before cutoff & re-skip
    await request(harness.app.getHttpServer())
      .delete(`/api/v1/memberships/${membership_id}/meal-skips/${skip_id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .expect(200);

    const reskip = await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/meal-skips`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ dates: ['2027-02-01'], meal_types: ['breakfast'] })
      .expect(201);
    expect(reskip.body.data.accepted).toHaveLength(1);

    // Exactly at cutoff (21:00:00 IST on 2027-01-31) -> CUTOFF_PASSED
    fake_now = new Date('2027-01-31T15:30:00.000Z');
    const at_cutoff = await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/meal-skips`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ dates: ['2027-02-01'], meal_types: ['breakfast'] })
      .expect(201);
    expect(at_cutoff.body.data.rejected[0].code).toBe('CUTOFF_PASSED');

    // Extra order before lunch cutoff (lunch is 10:00 IST on Feb 1 = 04:30 UTC)
    const extra = await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/extra-orders`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ meal_date: '2027-02-01', meal_type: 'lunch', quantity: 2 })
      .expect(201);
    expect(extra.body.data.unit_paise).toBe(6500);

    // Member cannot skip another member's membership
    await request(harness.app.getHttpServer())
      .post(`/api/v1/memberships/${membership_id}/meal-skips`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ dates: ['2027-02-02'], meal_types: ['lunch'] })
      .expect(403);
  });
});
