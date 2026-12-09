'use client';
import { useT } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { SettingForm } from '@/components/SettingForm';
export default function Page() {
  const t = useT();
  return <SettingsShell title={t('ui.s.general')}><SettingForm settingKey="institute.contact" title={t('st.contact')} desc={t('st.contactDesc')} fields={[
    { name: 'phone', label: t('ui.p.phone'), type: 'tel', placeholder: '+947XXXXXXXX' }, { name: 'whatsapp', label: 'WhatsApp', type: 'tel', placeholder: '+947XXXXXXXX' },
    { name: 'email', label: t('ui.p.email'), type: 'email' }, { name: 'hours', label: t('st.hours') }, { name: 'hoursSi', label: t('st.hoursSi') },
    { name: 'address', label: t('ref.address'), type: 'textarea' }, { name: 'addressSi', label: t('st.addressSi'), type: 'textarea' },
    { name: 'facebook', label: 'Facebook URL', type: 'text' }, { name: 'instagram', label: 'Instagram URL', type: 'text' },
    { name: 'youtube', label: 'YouTube URL', type: 'text' }, { name: 'tiktok', label: 'TikTok URL', type: 'text' },
    { name: 'whatsappMessage', label: t('st.whatsappMessage') },
    { name: 'mapEmbedUrl', label: t('st.mapEmbedUrl'), type: 'text', placeholder: 'https://www.google.com/maps/embed?pb=…' },
    { name: 'mapLink', label: t('st.mapLink'), type: 'text', placeholder: 'https://maps.app.goo.gl/…' }]} /></SettingsShell>;
}
