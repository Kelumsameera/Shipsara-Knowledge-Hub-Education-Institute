'use client';
import Link from 'next/link';
import { useLocale, useT, setLocale } from '@/lib/i18n';
import { SettingsShell } from '@/components/Settings';
import { useLoad, State } from '@/components/Views';

function Profile() {
  const t = useT(); const l = useLocale();
  const { data: me, loading, error } = useLoad<any>('/auth/me');
  const role = (k: string) => k.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  return (
    <State loading={loading} error={error}>
      {me && (<>
        <section className="card">
          <div className="row" style={{ gap: '1rem', marginBottom: '1rem' }}>
            <span className="avatar" style={{ width: 56, height: 56, fontSize: '1.2rem' }} aria-hidden>{me.displayName.split(/\s+/).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase()}</span>
            <div><b style={{ fontSize: '1.15rem' }}>{me.displayName}</b><div className="muted" style={{ fontSize: '.85rem' }}>{role(me.activeRole)}</div></div>
          </div>
          <dl className="kv">
            <dt>{t('ui.p.name')}</dt><dd>{me.displayName}</dd>
            <dt>{t('ui.p.email')}</dt><dd>{me.email ?? <span className="muted">{t('ui.p.notSet')}</span>}</dd>
            <dt>{t('ui.p.phone')}</dt><dd>{me.phone ?? <span className="muted">{t('ui.p.notSet')}</span>}</dd>
            <dt>{t('ui.p.roles')}</dt><dd>{[...new Set(me.roles.map((r: any) => r.role.key))].map((k) => role(String(k))).join(', ')}</dd>
            <dt>{t('ui.p.mfa')}</dt><dd>{me.mfaEnabled ? t('ui.p.mfaOn') : t('ui.p.mfaOff')}</dd>
          </dl>
          <p className="muted" style={{ fontSize: '.85rem', marginTop: '1rem', marginBottom: 0 }}>{t('ui.p.contactOffice')}</p>
        </section>
        <section className="card">
          <div className="opt-row"><div className="lb"><b>{t('ui.p.language')}</b></div>
            <div className="seg" role="group" aria-label={t('ui.p.language')}>
              <button type="button" aria-pressed={l === 'si'} onClick={() => l !== 'si' && setLocale('si')} lang="si">සිංහල</button>
              <button type="button" aria-pressed={l === 'en'} onClick={() => l !== 'en' && setLocale('en')} lang="en">English</button>
            </div></div>
          <div className="opt-row"><div className="lb"><b>{t('ui.n.appearance')}</b></div><Link className="btn btn-ghost btn-sm" href="/settings/appearance">{t('ui.s.openPage')}</Link></div>
        </section>
      </>)}
    </State>
  );
}
export default function Page() { const t = useT(); return <SettingsShell title={t('ui.s.profile')}><Profile /></SettingsShell>; }
