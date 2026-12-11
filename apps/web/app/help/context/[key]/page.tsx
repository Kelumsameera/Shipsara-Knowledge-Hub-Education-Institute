import { HelpContextRedirect } from '@/components/Help';

export const metadata = { robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <HelpContextRedirect ctx={key} />;
}
