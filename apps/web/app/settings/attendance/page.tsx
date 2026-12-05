'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('ui.s.attendance')}><SettingForm settingKey="settings.attendance" title={t('ui.s.attendance')} fields={[{ name: 'lateGraceMinutes', label: t('st.lateGrace'), type: 'number', min: 0, max: 60, hint: t('st.lateGraceHint') }]} /></SettingsShell>;
}
