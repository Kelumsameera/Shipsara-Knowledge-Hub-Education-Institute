import { PrismaClient } from '@skh/database';
import { decrypt } from './core';

export interface Integration<S = Record<string, string>, P = Record<string, unknown>> {
  configured: boolean; enabled: boolean; sandbox: boolean; provider: string; source: 'database' | 'environment' | 'none'; secrets: S; config: P;
}

/** Environment fallbacks per integration kind: secret keys and public keys. */
const ENV: Record<string, { provider: string; secrets: Record<string, string>; config?: Record<string, string>; required: string[] }> = {
  ZOOM: { provider: 'zoom', secrets: { accountId: 'ZOOM_ACCOUNT_ID', clientId: 'ZOOM_CLIENT_ID', clientSecret: 'ZOOM_CLIENT_SECRET', webhookSecret: 'ZOOM_WEBHOOK_SECRET' }, config: { defaultHost: 'ZOOM_DEFAULT_HOST' }, required: ['accountId', 'clientId', 'clientSecret'] },
  PAYHERE: { provider: 'payhere', secrets: { merchantSecret: 'PAYHERE_MERCHANT_SECRET' }, config: { merchantId: 'PAYHERE_MERCHANT_ID' }, required: ['merchantSecret'] },
  SMS: { provider: 'notifylk', secrets: { apiKey: 'NOTIFYLK_API_KEY' }, config: { userId: 'NOTIFYLK_USER_ID', senderId: 'NOTIFYLK_SENDER_ID' }, required: ['apiKey'] },
  STORAGE: { provider: 's3', secrets: { accessKeyId: 'S3_ACCESS_KEY_ID', secretAccessKey: 'S3_SECRET_ACCESS_KEY' }, config: { endpoint: 'S3_ENDPOINT', region: 'S3_REGION', bucket: 'S3_BUCKET', forcePathStyle: 'S3_FORCE_PATH_STYLE' }, required: ['accessKeyId', 'secretAccessKey', 'bucket'] },
  SMTP: { provider: 'smtp', secrets: { pass: 'SMTP_PASS' }, config: { host: 'SMTP_HOST', port: 'SMTP_PORT', user: 'SMTP_USER', from: 'SMTP_FROM' }, required: ['host'] },
};

/**
 * Read an integration: an enabled database configuration (secrets AES-GCM encrypted) wins over environment variables.
 * Secrets returned here are for server-side use only and must never be sent to a client.
 */
export async function getIntegration<S = Record<string, string>, P = Record<string, unknown>>(db: PrismaClient, kind: string): Promise<Integration<S, P>> {
  const row = await db.integrationConfig.findUnique({ where: { kind } });
  if (row?.isEnabled && row.secretsEnc) {
    return { configured: true, enabled: true, sandbox: row.isSandbox, provider: row.provider, source: 'database', secrets: JSON.parse(decrypt(row.secretsEnc)) as S, config: (row.publicConfig ?? {}) as P };
  }
  const e = ENV[kind];
  if (!e) return { configured: false, enabled: false, sandbox: true, provider: 'none', source: 'none', secrets: {} as S, config: {} as P };
  const secrets = Object.fromEntries(Object.entries(e.secrets).map(([k, v]) => [k, process.env[v] ?? ''])) as Record<string, string>;
  const config = Object.fromEntries(Object.entries(e.config ?? {}).map(([k, v]) => [k, process.env[v] ?? ''])) as Record<string, string>;
  const all = { ...secrets, ...config };
  const configured = e.required.every((k) => !!all[k]);
  return { configured, enabled: configured, sandbox: process.env[`${kind}_SANDBOX`] !== 'false', provider: e.provider, source: configured ? 'environment' : 'none', secrets: secrets as S, config: config as P };
}

/** Show that a secret exists without revealing it. */
export const maskSecret = (v?: string | null) => (!v ? null : v.length <= 4 ? '••••' : `••••${v.slice(-4)}`);
