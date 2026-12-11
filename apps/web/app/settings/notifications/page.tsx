'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
const hours: [string, string][] = Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, '0')}:00`]);
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('ui.s.notifications')} help="settings.notifications"><SettingForm settingKey="settings.notifications" title={t('st.quiet')} desc={t('st.quietDesc')} fields={[{ name: 'quietStartHour', label: t('st.quietStart'), type: 'select', options: hours }, { name: 'quietEndHour', label: t('st.quietEnd'), type: 'select', options: hours }]} /></SettingsShell>;
}
