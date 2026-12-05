'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { SettingsShell, useSections } from '@/components/Settings';

function Hub() {
  const t = useT(); const list = useSections();
  return (
    <div className="kpis">
      {list.map((s) => s.ready ? (
        <Link key={s.href} href={s.href} className="kpi"><span className="ico" aria-hidden><s.icon size={20} /></span><span><span className="v" style={{ display: 'block', fontSize: '1rem' }}>{t(s.key)}</span><span className="l">{t('ui.s.openPage')}</span></span></Link>
      ) : (
        <div key={s.href} className="kpi" aria-disabled="true" style={{ opacity: .6 }}><span className="ico" aria-hidden><s.icon size={20} /></span><span><span className="v" style={{ display: 'block', fontSize: '1rem' }}>{t(s.key)}</span><span className="l">{t('ui.soonTitle')}</span></span></div>
      ))}
    </div>
  );
}
export default function Page() { const t = useT(); return <SettingsShell title={t('ui.s.title')} subtitle={t('ui.s.desc')}><Hub /></SettingsShell>; }
