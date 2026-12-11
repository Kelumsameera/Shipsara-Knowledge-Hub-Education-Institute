import { getLocale } from '@/lib/server';
import { SiteHeader, SiteFooter } from '@/components/SiteChrome';

/** Help Center pages use the public website frame; content is loaded client-side with the reader's session. */
export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return <><SiteHeader locale={locale} /><main id="main" className="section"><div className="wrap">{children}</div></main><SiteFooter locale={locale} /></>;
}
