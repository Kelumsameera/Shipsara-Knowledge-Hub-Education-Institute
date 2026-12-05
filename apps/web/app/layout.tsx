import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { getLocale } from '@/lib/server';
import { LocaleProvider } from '@/lib/i18n';
import { cookies } from 'next/headers';
import { PrefsProvider } from '@/lib/theme';
import { ToastProvider } from '@/components/Ui';
import { PREF_COOKIE, decodePrefs, htmlAttrs } from '@/lib/prefs';
import './globals.css';

// Self-hosted (OFL) so builds never depend on reaching Google Fonts.
const inter = localFont({ src: './fonts/inter-latin-wght-normal.woff2', weight: '100 900', variable: '--font-inter', display: 'swap' });
const sinhala = localFont({ src: [
    { path: './fonts/noto-sans-sinhala-sinhala-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-700-normal.woff2', weight: '700', style: 'normal' },
    { path: './fonts/noto-sans-sinhala-sinhala-800-normal.woff2', weight: '800', style: 'normal' },
  ], variable: '--font-sinhala', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_WEB_URL ?? 'http://localhost:3000'),
  title: { default: 'Sipsara Knowledge Hub | සිප්සර', template: '%s | Sipsara Knowledge Hub' },
  description: 'හීන විතරක් අරන් එන්න — Physical, online and recorded classes for school students in Sri Lanka.',
  icons: { icon: '/brand/logo.png', apple: '/brand/logo.png' },
  openGraph: { siteName: 'Sipsara Knowledge Hub', images: ['/brand/logo.png'], locale: 'si_LK', type: 'website' },
  manifest: '/manifest.webmanifest',
};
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
