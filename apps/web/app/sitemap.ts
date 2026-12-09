import { SITE_URL } from '@/lib/siteUrl';
import { publicGet } from '@/lib/server';
import type { MetadataRoute } from 'next';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = SITE_URL;
  const courses = (await publicGet<Array<{ slug: string }>>('/courses', 3600)) ?? [];
  const pages = ['', '/courses', '/classes', '/register', '/login', '/p/about', '/p/faq', '/p/privacy', '/p/terms', '/p/refunds', '/p/safety'];
  return [
    ...pages.map((p) => ({ url: `${base}${p}`, changeFrequency: 'weekly' as const, priority: p === '' ? 1 : 0.7 })),
    ...courses.map((c) => ({ url: `${base}/courses/${c.slug}`, changeFrequency: 'weekly' as const, priority: 0.8 })),
  ];
}
