import { openGraph } from '@/lib/og';
import { SITE_URL } from '@/lib/siteUrl';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { getLocale, publicGet } from '@/lib/server';
import { LocaleProvider } from '@/lib/i18n';
import { cookies } from 'next/headers';
import { PrefsProvider } from '@/lib/theme';
import { ToastProvider } from '@/components/Ui';
import { PREF_COOKIE, decodePrefs, htmlAttrs } from '@/lib/prefs';
import './globals.css';
import './sipsara-brand.css';

// Self-hosted (OFL) so builds never depend on reaching Google Fonts.
const inter = localFont({ src: './fonts/inter-latin-wght-normal.woff2', weight: '100 900', variable: '--font-inter', display: 'swap' });
const sinhala = localFont({ src: [
    { path: './fonts/noto-sans-sinhala-sinhala-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-700-normal.woff2', weight: '700', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-800-normal.woff2', weight: '800', style: 'normal' },
  ], variable: '--font-sinhala', display: 'swap' });

const defaultMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Sipsara Knowledge Hub | සිප්සාරා', template: '%s | Sipsara Knowledge Hub' },
  description: 'හීන විතරක් අරන් එන්න — Physical, online and recorded classes for school students in Sri Lanka.',
  icons: { icon: '/icons/favicon-48.png', apple: '/icons/apple-touch-icon.png' },
  openGraph: openGraph(),
  twitter: { card: 'summary_large_image', images: ['/brand/share.jpg'] },
  manifest: '/manifest.webmanifest',
};
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const seo = await publicGet<{ titleEn?: string; titleSi?: string; descriptionEn?: string; descriptionSi?: string; keywordsEn?: string; keywordsSi?: string; noIndex?: boolean }>('/settings').then((x) => (x as any)?.['institute.seo']).catch(() => null);
  const title = locale === 'si' ? seo?.titleSi || seo?.titleEn : seo?.titleEn;
  const description = locale === 'si' ? seo?.descriptionSi || seo?.descriptionEn : seo?.descriptionEn;
  const keywords = (locale === 'si' ? seo?.keywordsSi || seo?.keywordsEn : seo?.keywordsEn)?.split(',').map((x: string) => x.trim()).filter(Boolean);
  return { ...defaultMetadata, title: { default: title || (defaultMetadata.title as any).default, template: '%s | Sipsara Knowledge Hub' }, description: description || defaultMetadata.description, keywords, robots: seo?.noIndex ? { index: false, follow: false } : undefined };
}
export const viewport: Viewport = { themeColor: '#310D70', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const prefs = decodePrefs((await cookies()).get(PREF_COOKIE)?.value);
  const { style, ...attrs } = htmlAttrs(prefs);
  const styleObj = Object.fromEntries((style ?? '').split(';').filter(Boolean).map((kv) => kv.split(':') as [string, string]));
  return (
    <html lang={locale} className={`${inter.variable} ${sinhala.variable}`} {...attrs} style={styleObj as React.CSSProperties} suppressHydrationWarning>
      <body>
        <a className="skip" href="#main">{locale === 'si' ? 'අන්තර්ගතයට යන්න' : 'Skip to content'}</a>
        <LocaleProvider locale={locale}><PrefsProvider initial={prefs}><ToastProvider>{children}</ToastProvider></PrefsProvider></LocaleProvider>
      </body>
    </html>
  );
}
