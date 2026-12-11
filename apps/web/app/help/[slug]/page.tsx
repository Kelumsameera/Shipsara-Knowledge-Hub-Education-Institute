import { notFound } from 'next/navigation';
import { HELP_SLUG_RE } from '@skh/config';
import { HelpArticleView } from '@/components/Help';

export const metadata = { robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!HELP_SLUG_RE.test(slug)) notFound();
  return <HelpArticleView slug={slug} />;
}
