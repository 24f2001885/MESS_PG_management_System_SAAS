import request from 'supertest';
import { create_test_harness, reset_test_state, type TestHarness } from './helpers/test-app';

describe('P1 CSV Uploads, Parsing, Formula Neutralization & Idempotent Approval', () => {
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

  async function setup_owner_with_property() {
    await request(harness.app.getHttpServer())
      .post('/api/v1/auth/otp-requests')
      .send({ phone: '9855555555' })
      .expect(200);
    const code = harness.otp.get_last_code('+919855555555')!;
    const login = await request(harness.app.getHttpServer())
      .post('/api/v1/auth/sessions')
      .send({ phone: '9855555555', code })
      .expect(201);
    const token = login.body.data.access_token as string;

    const biz = await request(harness.app.getHttpServer())
      .post('/api/v1/businesses')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Laxmi Mess', kind: 'mess' })
      .expect(201);
    const business_id = biz.body.data.id as string;

    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/properties`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Main Kitchen',
        address: '45 College Road',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411004',
        latitude: 18.5204,
        longitude: 73.8567,
      })
      .expect(201);

    return { token, business_id };
  }

  it('uploads CSV, neutralizes formulas, repairs bad row, preserves opening_due_paise & approves idempotently', async () => {
    const { token, business_id } = await setup_owner_with_property();

    const csv = [
      'full_name,phone,joined_on,opening_due_rupees',
      '"=CMD(""calc"")",9866666661,2026-12-01,450.50',
      'Bad Phone User,12345,2026-12-01,100',
    ].join('\n');

    const presign = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/uploads`)
      .set('Authorization', `Bearer ${token}`)
      .send({ content_type: 'text/csv', size: Buffer.byteLength(csv), kind: 'csv_import' })
      .expect(201);

    await request(harness.app.getHttpServer())
      .put(presign.body.data.upload_url)
      .set('Content-Type', 'text/csv')
      .send(csv)
      .expect(200);

    const job_res = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/import-jobs`)
      .set('Authorization', `Bearer ${token}`)
      .send({ source: 'csv', s3_key: presign.body.data.s3_key })
      .expect(201);
    const job_id = job_res.body.data.id as string;

    const detail = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/import-jobs/${job_id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const rows = detail.body.data.rows as Array<{
      id: string;
      status: string;
      raw_data: { full_name: string };
      parsed_data: { opening_due_paise?: string } | null;
    }>;
    expect(rows).toHaveLength(2);
    expect(rows[0]!.raw_data.full_name.startsWith("'=")).toBe(true);
    expect(rows[0]!.parsed_data?.opening_due_paise).toBe('45050');
    expect(rows[1]!.status).toBe('pending');

    // Cannot approve while pending error row exists
    await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/import-jobs/${job_id}/approvals`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(422);

    // Fix bad row
    await request(harness.app.getHttpServer())
      .patch(`/api/v1/businesses/${business_id}/import-jobs/${job_id}/rows/${rows[1]!.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        status: 'approved',
        parsed_data: {
          full_name: 'Fixed Member',
          phone: '9866666662',
          joined_on: '2026-12-01',
          opening_due_rupees: '100',
        },
      })
      .expect(200);

    // First approval imports 2 members
    const approve_1 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/import-jobs/${job_id}/approvals`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);
    expect(approve_1.body.data.imported_count).toBe(2);

    // Second approval is idempotent
    const approve_2 = await request(harness.app.getHttpServer())
      .post(`/api/v1/businesses/${business_id}/import-jobs/${job_id}/approvals`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);
    expect(approve_2.body.data.imported_count).toBe(2);

    // Verify opening_due_paise is preserved on import_rows for P3
    const after_detail = await request(harness.app.getHttpServer())
      .get(`/api/v1/businesses/${business_id}/import-jobs/${job_id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(after_detail.body.data.rows[0].parsed_data.opening_due_paise).toBe('45050');
    expect(after_detail.body.data.rows[1].parsed_data.opening_due_paise).toBe('10000');
  });
});
