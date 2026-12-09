import { SITE_URL } from '@/lib/siteUrl';
import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  const base = SITE_URL;
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/portal', '/student', '/parent', '/teacher', '/admin', '/scan', '/invite', '/reset-password'] }], sitemap: `${base}/sitemap.xml` };
}
