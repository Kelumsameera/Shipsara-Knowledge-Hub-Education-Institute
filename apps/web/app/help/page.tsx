import type { Metadata } from 'next';
import { getLocale } from '@/lib/server';
import { HelpCenter } from '@/components/Help';

export async function generateMetadata(): Promise<Metadata> {
  const si = (await getLocale()) === 'si';
  return { title: si ? 'උදව් මධ්‍යස්ථානය' : 'Help Center', description: si ? 'සිප්සාරා දැනුම් කේන්ද්‍රය භාවිත කිරීමේ මාර්ගෝපදේශ සහ අත්පොත්.' : 'Guides and manuals for using Sipsara Knowledge Hub.', alternates: { canonical: '/help' } };
}
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return <HelpCenter q={typeof q === 'string' ? q.slice(0, 80) : ''} />;
}
