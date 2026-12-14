import type { Metadata } from 'next';
import { t } from '@skh/i18n';
import { getLocale } from '@/lib/server';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: t(locale, 'nav.login'), robots: { index: false, follow: true } };
}
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
