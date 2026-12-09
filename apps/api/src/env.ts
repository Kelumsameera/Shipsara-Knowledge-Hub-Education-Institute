import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  APP_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes base64'),
  QR_SIGNING_SECRET: z.string().min(32),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
});

/**
 * True on any hosted deployment (Render sets RENDER=true), even if NODE_ENV was left unset there.
 * Used for transport hardening (Secure cookies, no Swagger) so a missing NODE_ENV never weakens production.
 */
export const isDeployed = () => process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';

export function loadEnv() {
  const r = schema.safeParse(process.env);
  if (!r.success) {
    console.error('Invalid environment:', r.error.flatten().fieldErrors);
    process.exit(1);
  }
  if (r.data.NODE_ENV === 'production' && /dev|change/i.test(r.data.JWT_SECRET)) {
    console.error('Refusing to start: development secrets in production.');
    process.exit(1);
  }
  return r.data;
}
