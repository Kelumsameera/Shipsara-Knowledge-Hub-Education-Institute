import { SITE_URL } from '@/lib/siteUrl';

/** Structured data for search engines. "<" is escaped, so text from the database can never close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
export const breadcrumbs = (items: [name: string, path: string][]) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE_URL}${path}` })),
});
export const PROVIDER = { '@type': 'EducationalOrganization', name: 'Sipsara Knowledge Hub', alternateName: 'සිප්සාරා', url: SITE_URL };
