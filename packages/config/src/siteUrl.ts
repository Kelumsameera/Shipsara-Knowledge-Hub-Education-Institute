/** The institute's live website. */
export const LIVE_SITE = 'https://sipsara.com';

const isLocal = (u: string) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u);

/**
 * Public website address for links in messages and redirects: PUBLIC_WEB_URL, then WEB_ORIGIN (first entries).
 * On a deployed host a localhost value is a leftover setting and is ignored, so real people never get a dead link.
 */
export function publicSiteUrl(env: Record<string, string | undefined> = process.env): string {
  const deployed = env.RENDER === 'true' || env.NODE_ENV === 'production';
  const candidates = [env.PUBLIC_WEB_URL, env.WEB_ORIGIN].flatMap((v) => (v ?? '').split(',')).map((v) => v.trim().replace(/\/+$/, '')).filter(Boolean);
  return candidates.find((u) => !deployed || !isLocal(u)) ?? (deployed ? LIVE_SITE : 'http://localhost:3000');
}
