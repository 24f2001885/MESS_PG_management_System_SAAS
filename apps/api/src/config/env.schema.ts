import { z } from 'zod';

const env_schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  VALKEY_URL: z.string().min(1, 'VALKEY_URL is required'),
  CORS_ORIGINS: z.string().default(''),
});

export type AppEnv = z.infer<typeof env_schema>;

export function load_env(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = env_schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment configuration: ${issues.join('; ')}`);
  }
  return parsed.data;
}

export function parse_cors_origins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}
