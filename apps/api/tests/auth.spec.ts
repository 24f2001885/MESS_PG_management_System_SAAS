import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P1 Auth, Sessions, Consents & Account Deletion', () => {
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

  async function sign_in_via_otp(phone: string, cookie_mode = false) {
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone })
      .expect(200);
    const code = harness.otp.get_last_code(`+91${phone.replace(/^\+91/, '')}`)!;
    const res = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/sessions')
      .send({ phone, code, device_name: 'TestPhone', cookie_mode })
      .expect(201);
    return res;
  }

  it('completes OTP sign-in, password setup/login, refresh rotation & reuse family revocation', async () => {
    const login = await sign_in_via_otp('9876543210');
    const access_1 = login.body.data.access_token as string;
    const refresh_1 = login.body.data.refresh_token as string;

    // Set password & full name
    await request(harness.app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${access_1}`)
      .send({ full_name: 'Abhishek Owner', language: 'hi', password: 'StrongPassword#2026' })
      .expect(200);

    // Password sign-in works
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/password-sessions')
      .send({ phone: '9876543210', password: 'StrongPassword#2026' })
      .expect(201);

    // Refresh once -> gets refresh_2
    const refresh_res = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/token-refreshes')
      .send({ refresh_token: refresh_1 })
      .expect(200);
    const refresh_2 = refresh_res.body.data.refresh_token as string;

    // Reuse old refresh_1 -> revokes entire family including refresh_2
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/token-refreshes')
      .send({ refresh_token: refresh_1 })
      .expect(401);

    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/token-refreshes')
      .send({ refresh_token: refresh_2 })
      .expect(401);
  });

  it('enforces OTP attempt lockout and phone rate limit', async () => {
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9876543211' })
      .expect(200);

    for (let i = 0; i < 5; i += 1) {
      await request(harness.app.getHttpServer())
        .post('/api/v1/auth/sessions')
        .send({ phone: '9876543211', code: '000000' })
        .expect(401);
    }

    const locked = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/sessions')
      .send({ phone: '9876543211', code: harness.otp.get_last_code('+919876543211')! })
      .expect(401);
    expect(locked.body.error.code).toBe('OTP_LOCKED');

    // 2 more OTP requests allowed (total 3 per 15 min), 4th returns 429
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9876543211' })
      .expect(200);
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9876543211' })
      .expect(200);
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9876543211' })
      .expect(429);
  });

  it('enforces cookie CSRF check and OTP-confirmed account deletion', async () => {
    const login = await sign_in_via_otp('9876543212', true);
    const cookies = login.headers['set-cookie'] as unknown as string[];
    const csrf_token = login.body.data.csrf_token as string;
    const access_token = login.body.data.access_token as string;

    // Cookie mutation without X-CSRF-Token -> 403
    await request(harness.app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Cookie', cookies)
      .send({ full_name: 'No CSRF' })
      .expect(403);

    // Cookie mutation with valid X-CSRF-Token -> 200
    await request(harness.app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', csrf_token)
      .send({ full_name: 'With CSRF' })
      .expect(200);

    // Delete account requires fresh OTP
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9876543212' })
      .expect(200);
    const delete_code = harness.otp.get_last_code('+919876543212')!;

    const del_res = await request(harness.app.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${access_token}`)
      .send({ code: delete_code })
      .expect(200);
    expect(del_res.body.data.deletion_due_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Deleted user cannot use old access or refresh tokens
    await request(harness.app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${access_token}`)
      .expect(401);
  });

  it('blocks minor without guardian consent from creating join request', async () => {
    const login = await sign_in_via_otp('9876543213');
    const token = login.body.data.access_token as string;
    const current_year = new Date().getUTCFullYear();

    await request(harness.app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ date_of_birth: `${current_year - 16}-05-10` })
      .expect(200);

    const blocked = await request(harness.app.getHttpServer())
      .post('/api/v1/join-requests')
      .set('Authorization', `Bearer ${token}`)
      .send({ property_id: '0195a000-0000-7000-8000-000000000001' })
      .expect(400);
    expect(blocked.body.error.code).toBe('GUARDIAN_CONSENT_REQUIRED');
  });
});
