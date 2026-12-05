import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Sinhala } from 'next/font/google';
import { getLocale } from '@/lib/server';
import { LocaleProvider } from '@/lib/i18n';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const sinhala = Noto_Sans_Sinhala({ subsets: ['sinhala'], weight: ['400', '600', '700', '800'], variable: '--font-sinhala', display: 'swap' });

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
  return (
    <html lang={locale} className={`${inter.variable} ${sinhala.variable}`}>
      <body>
        <a className="skip" href="#main">{locale === 'si' ? 'අන්තර්ගතයට යන්න' : 'Skip to content'}</a>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
