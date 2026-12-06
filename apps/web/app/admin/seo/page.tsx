'use client';

import { PortalShell } from '@/components/Portal';
import { SettingForm } from '@/components/SettingForm';
import { useT } from '@/lib/i18n';

export default function Page() {
  const t = useT();
  return <PortalShell title={t('ui.n.seo')} subtitle={t('ui.n.seoHint')}>
    <SettingForm settingKey="institute.seo" title={t('ui.n.seo')} desc={t('ui.n.seoHint')} fields={[
      { name: 'titleEn', label: `${t('ui.n.seoTitle')} (English)` },
      { name: 'titleSi', label: `${t('ui.n.seoTitle')} (සිංහල)` },
      { name: 'descriptionEn', label: `${t('ui.n.seoDescription')} (English)`, type: 'textarea' },
      { name: 'descriptionSi', label: `${t('ui.n.seoDescription')} (සිංහල)`, type: 'textarea' },
      { name: 'keywordsEn', label: `${t('ui.n.seoKeywords')} (English)`, hint: 'Comma-separated' },
      { name: 'keywordsSi', label: `${t('ui.n.seoKeywords')} (සිංහල)`, hint: 'Comma-separated' },
      { name: 'noIndex', label: t('ui.n.seoNoIndex'), type: 'checkbox' },
    ]} />
  </PortalShell>;
}
