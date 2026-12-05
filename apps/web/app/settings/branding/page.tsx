'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('ui.s.branding')}><SettingForm settingKey="institute.branding" title={t('ui.s.branding')} desc={t('st.brandingDesc')} fields={[{ name: 'tagline', label: t('st.tagline') }, { name: 'taglineSi', label: t('st.taglineSi') }]} /></SettingsShell>;
}
