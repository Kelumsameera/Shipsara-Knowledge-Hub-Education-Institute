/** Public site origin: explicit PUBLIC_WEB_URL, else Vercel's production domain, else local dev. */
export const SITE_URL = (
  process.env.PUBLIC_WEB_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '') ||
  'http://localhost:3000'
).replace(/\/$/, '');
