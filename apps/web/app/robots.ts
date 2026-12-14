import { SITE_URL } from '@/lib/siteUrl';
import type { MetadataRoute } from 'next';
/** Rules match by prefix, so "/teacher" alone would also hide the public "/teachers" page. */
const area = (p: string) => [`${p}/`, `${p}$`];
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: [...['/portal', '/student', '/parent', '/teacher', '/admin', '/scan', '/visits', '/settings', '/learn', '/support', '/notifications', '/receipt'].flatMap(area), '/invite', '/reset-password', '/verify/', '/api/v1/auth/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
