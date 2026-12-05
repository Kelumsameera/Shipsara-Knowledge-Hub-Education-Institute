'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('st.securityPolicy')}><SettingForm settingKey="settings.security" title={t('st.securityPolicy')} fields={[{ name: 'requireAdminMfa', label: t('st.requireMfa'), type: 'checkbox', hint: t('st.requireMfaHint') }]} /></SettingsShell>;
}
