import type { MetadataRoute } from 'next';
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000';
  return ['', '/classes', '/register', '/login', '/p/about', '/p/faq', '/p/privacy', '/p/terms', '/p/refunds', '/p/safety'].map((p) => ({ url: `${base}${p}`, changeFrequency: 'weekly' }));
}
