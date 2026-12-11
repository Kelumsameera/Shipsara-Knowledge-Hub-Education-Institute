import { notFound } from 'next/navigation';
import { HELP_SLUG_RE } from '@skh/config';
import { HelpCenter } from '@/components/Help';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!HELP_SLUG_RE.test(slug)) notFound();
  return <HelpCenter category={slug} />;
}
