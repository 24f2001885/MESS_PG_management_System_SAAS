import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { load_env } from '../src/config/env.schema';
import { PrismaService } from '../src/database/prisma.service';
import { ValkeyService } from '../src/database/valkey.service';
import { configure_app } from '../src/main';

describe('Health contract & error envelope', () => {
  let app: INestApplication;
  const mock_prisma = {
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
    check_database: jest.fn<Promise<boolean>, []>(),
  };
  const mock_valkey = {
    onModuleDestroy: jest.fn(),
    check_cache: jest.fn<Promise<boolean>, []>(),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const module_ref = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mock_prisma)
      .overrideProvider(ValkeyService)
      .useValue(mock_valkey)
      .compile();

    app = module_ref.createNestApplication();
    configure_app(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('returns 200 with exact contract when database and cache are ok', async () => {
    mock_prisma.check_database.mockResolvedValue(true);
    mock_valkey.check_cache.mockResolvedValue(true);

    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body).toEqual({
      data: {
        status: 'ok',
        database: 'ok',
        cache: 'ok',
      },
      meta: {},
    });
  });

  it('returns 503 with SERVICE_UNAVAILABLE when database is down', async () => {
    mock_prisma.check_database.mockResolvedValue(false);
    mock_valkey.check_cache.mockResolvedValue(true);

    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('X-Request-Id', 'req-db-down-1')
      .expect(503);

    expect(res.body).toEqual({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'One or more dependencies are unavailable. Please try again.',
        details: ['database_unavailable'],
        request_id: 'req-db-down-1',
      },
    });
  });

  it('returns 503 with SERVICE_UNAVAILABLE when cache is down', async () => {
    mock_prisma.check_database.mockResolvedValue(true);
    mock_valkey.check_cache.mockResolvedValue(false);

    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);

    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.details).toEqual(['cache_unavailable']);
    expect(typeof res.body.error.request_id).toBe('string');
  });

  it('returns 404 in TDR error envelope for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);

    expect(res.body.error).toMatchObject({
      code: 'NOT_FOUND',
      details: [],
    });
    expect(res.body.error.request_id).toBe(res.headers['x-request-id']);
  });

  it('fails fast when required env vars are missing', () => {
    expect(() => load_env({ NODE_ENV: 'test', VALKEY_URL: 'redis://localhost:6379' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
