'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('ui.s.academic')}><SettingForm settingKey="settings.academic" title={t('st.idFormat')} desc={t('st.idFormatDesc')} fields={[{ name: 'studentIdFormat', label: t('st.idFormat'), hint: t('st.idFormatHint') }]} /></SettingsShell>;
}
