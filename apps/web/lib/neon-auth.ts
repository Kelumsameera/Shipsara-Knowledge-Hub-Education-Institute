import { createAuthClient } from '@neon/auth';
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla';

const baseUrl = process.env.NEXT_PUBLIC_NEON_AUTH_BASE_URL;

export const neonAuth = baseUrl
  ? createAuthClient(baseUrl, { adapter: BetterAuthVanillaAdapter() })
  : null;
