import { SITE_URL } from '@/lib/siteUrl';
import { publicGet } from '@/lib/server';
import type { MetadataRoute } from 'next';

/** Only pages that exist right now: a text page is listed when it is published. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [courses, classes, teachers, events, gallery, pages] = await Promise.all([
    publicGet<{ slug: string }[]>('/courses', 3600), publicGet<{ id: string }[]>('/classes', 3600), publicGet<{ id: string }[]>('/teachers', 3600),
    publicGet<unknown[]>('/events', 3600), publicGet<unknown[]>('/gallery', 3600), publicGet<{ slug: string; updatedAt: string }[]>('/pages', 3600),
  ]);
  const url = (path: string, priority: number, lastModified?: string) => ({ url: `${SITE_URL}${path}`, changeFrequency: 'weekly' as const, priority, ...(lastModified ? { lastModified } : {}) });
  return [
    url('', 1),
    ...['/courses', '/classes', '/teachers', '/register', '/contact'].map((p) => url(p, 0.8)),
    ...(events?.length ? [url('/events', 0.7)] : []), ...(gallery?.length ? [url('/gallery', 0.6)] : []), url('/help', 0.5),
    ...(courses ?? []).map((c) => url(`/courses/${c.slug}`, 0.8)),
    ...(classes ?? []).map((c) => url(`/classes/${c.id}`, 0.7)),
    ...(teachers ?? []).map((x) => url(`/teachers/${x.id}`, 0.5)),
    ...(pages ?? []).filter((p) => p.slug !== 'home').map((p) => url(`/p/${p.slug}`, 0.6, p.updatedAt)),
  ];
}
