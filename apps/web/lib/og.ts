import type { Metadata } from 'next';

export const SHARE_IMAGE = { url: '/brand/share.jpg', width: 1200, height: 630, alt: 'Sipsara Knowledge Hub' };
/** Link preview. Next replaces the whole openGraph object per page, so a page that sets its own must repeat the rest. */
export const openGraph = (over: { title?: string; description?: string; image?: string | null } = {}): Metadata['openGraph'] => ({
  siteName: 'Sipsara Knowledge Hub', locale: 'si_LK', alternateLocale: 'en_LK', type: 'website',
  ...(over.title ? { title: over.title } : {}), ...(over.description ? { description: over.description } : {}), images: [over.image || SHARE_IMAGE],
});
