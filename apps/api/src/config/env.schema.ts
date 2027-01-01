import { z } from 'zod';

const env_schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  VALKEY_URL: z.string().min(1, 'VALKEY_URL is required'),
  CORS_ORIGINS: z.string().default(''),
  JWT_PRIVATE_KEY: z.string().default(''),
  JWT_PUBLIC_KEY: z.string().default(''),
  CSRF_SECRET: z.string().default('local-dev-csrf-secret-change-in-prod'),
  OTP_HMAC_SECRET: z.string().default('local-dev-otp-hmac-secret-change-in-prod'),
  OTP_PROVIDER: z.enum(['fake', 'msg91']).default('fake'),
  MSG91_AUTH_KEY: z.string().default(''),
  MSG91_TEMPLATE_ID: z.string().default(''),
  PUSH_PROVIDER: z.enum(['fake', 'expo']).default('fake'),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  AWS_REGION: z.string().default('ap-south-1'),
  S3_BUCKET: z.string().default('messmate-local'),
});

export type AppEnv = z.infer<typeof env_schema>;

export function load_env(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = env_schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration: ${issues.join('; ')}`);
  }
  if (parsed.data.NODE_ENV === 'production') {
    if (parsed.data.OTP_PROVIDER === 'fake') {
      throw new Error('OTP_PROVIDER cannot be "fake" in production.');
    }
    if (parsed.data.PUSH_PROVIDER === 'fake') {
      throw new Error('PUSH_PROVIDER cannot be "fake" in production.');
    }
    if (!parsed.data.JWT_PRIVATE_KEY || !parsed.data.JWT_PUBLIC_KEY) {
      throw new Error('JWT_PRIVATE_KEY and JWT_PUBLIC_KEY are required in production.');
    }
  }
  return parsed.data;
}

export function parse_cors_origins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
