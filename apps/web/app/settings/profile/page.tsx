'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Camera, Trash2, CheckCircle2 } from 'lucide-react';
import { useLocale, useT, setLocale } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { SettingsShell } from '@/components/Settings';
import { useLoad, State } from '@/components/Views';
import { Dialog, Input, useToast } from '@/components/Ui';

const CODES: Record<string, string> = { CONTACT_IN_USE: 'pf.inUse', CODE_INVALID: 'pf.codeInvalid', CONTACT_UNCHANGED: 'pf.unchanged', VALIDATION: 'pf.badValue' };
const msg = (e: unknown, t: (k: string) => string) => e instanceof ApiError && CODES[e.code] ? t(CODES[e.code]) : errorMessage(e, t);

/** Two steps: send a code to the new address, then confirm it. The account changes only after confirmation. */
function ContactChange({ kind, onClose, onDone }: { kind: 'email' | 'phone'; onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast();
  const [sent, setSent] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function run(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); setBusy(true); const fd = new FormData(e.currentTarget);
    try {
      if (!sent) { const r = await api('/auth/profile/contact', { method: 'POST', body: { kind, value: String(fd.get('value') ?? '') } }); setSent(r.data.target); }
      else { await api('/auth/profile/contact/confirm', { method: 'POST', body: { kind, code: String(fd.get('code') ?? '').trim() } }); toast(true, t('pf.changed')); onDone(); }
    } catch (ex) { setErr(msg(ex, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={t(kind === 'email' ? 'pf.changeEmail' : 'pf.changePhone')}
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button form="ct-f" className="btn btn-primary" disabled={busy}>{t(sent ? 'pf.confirm' : 'pf.sendCode')}</button></>}>
      <form id="ct-f" onSubmit={run} noValidate key={sent ?? 'ask'}>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        {!sent ? <Input name="value" type={kind === 'email' ? 'email' : 'tel'} label={t(kind === 'email' ? 'pf.newEmail' : 'pf.newPhone')} required autoComplete={kind === 'email' ? 'email' : 'tel'} />
          : <><p className="alert alert-ok" role="status">{t('pf.codeSent', { target: sent })}</p>
            <Input name="code" label={t('pf.code')} required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} /></>}
      </form>
    </Dialog>
  );
}

function Profile() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const file = useRef<HTMLInputElement>(null);
  const [k, setK] = useState(0); const [change, setChange] = useState<'email' | 'phone' | null>(null);
  const { data: me } = useLoad<any>('/auth/me');
  const { data: p, loading, error } = useLoad<any>(`/auth/profile?k=${k}`);
  const [name, setName] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const role = (x: string) => x.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  const reload = () => setK(k + 1);
  async function saveName(e: React.FormEvent) {
    e.preventDefault(); if (!name) return; setBusy(true);
    try { await api('/auth/profile', { method: 'PATCH', body: { displayName: name } }); toast(true, t('dt.saved')); setName(null); reload(); }
    catch (ex) { toast(false, msg(ex, t)); }
    setBusy(false);
  }
  async function upload(f?: File) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024 || !['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) { toast(false, t('pf.photoBad')); return; }
    const fd = new FormData(); fd.append('file', f);
    try { await api('/auth/profile/photo', { method: 'POST', body: fd }); toast(true, t('pf.photoSaved')); reload(); }
    catch { toast(false, t('pf.photoBad')); }
    if (file.current) file.current.value = '';
  }
  async function removePhoto() { try { await api('/auth/profile/photo', { method: 'DELETE' }); toast(true, t('pf.photoRemoved')); reload(); } catch (ex) { toast(false, msg(ex, t)); } }
  const badge = (v: string | null, at: string | null) => v ? (at ? <span className="chip chip-ok"><CheckCircle2 size={12} aria-hidden /> {t('pf.verified')}</span> : <span className="chip chip-warn">{t('pf.unverified')}</span>) : null;

  return (
    <State loading={loading && !p} error={error}>
      {p && (<>
        <section className="card" aria-labelledby="pf-h">
          <h2 id="pf-h" className="sr-only">{t('ui.s.profile')}</h2>
          <div className="row" style={{ gap: '1rem', marginBottom: '1rem', alignItems: 'center' }}>
            {p.hasPhoto
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={`/api/v1/auth/profile/photo?v=${k}`} alt="" width={72} height={72} style={{ borderRadius: '50%', objectFit: 'cover' }} />
              : <span className="avatar" style={{ width: 72, height: 72, fontSize: '1.4rem' }} aria-hidden>{p.displayName.split(/\s+/).slice(0, 2).map((w: string) => w[0]).join('').toUpperCase()}</span>}
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: '1.15rem' }}>{p.displayName}</b>{me && <div className="muted" style={{ fontSize: '.85rem' }}>{role(me.activeRole)}</div>}
              <div className="row" style={{ gap: '.4rem', marginTop: '.5rem', flexWrap: 'wrap' }}>
                <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} aria-label={t('pf.uploadPhoto')} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => file.current?.click()}><Camera size={15} aria-hidden />{t('pf.uploadPhoto')}</button>
                {p.hasPhoto && <button type="button" className="btn btn-ghost btn-sm" onClick={removePhoto}><Trash2 size={15} aria-hidden />{t('pf.removePhoto')}</button>}
              </div>
              <small className="muted">{t('pf.photoHint')}</small>
            </div>
          </div>
          <form onSubmit={saveName} className="row" style={{ gap: '.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}><Input name="displayName" label={t('ui.p.name')} value={name ?? p.displayName} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} /></div>
            <button className="btn btn-primary btn-sm" disabled={busy || !name || name.trim() === p.displayName} style={{ marginBottom: '1rem' }}>{t('pf.saveName')}</button>
          </form>
          <dl className="kv">
            <dt>{t('ui.p.email')}</dt><dd className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>{p.email ?? <span className="muted">{t('ui.p.notSet')}</span>} {badge(p.email, p.emailVerifiedAt)}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChange('email')}>{t('pf.change')}</button></dd>
            <dt>{t('ui.p.phone')}</dt><dd className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>{p.phone ?? <span className="muted">{t('ui.p.notSet')}</span>} {badge(p.phone, p.phoneVerifiedAt)}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChange('phone')}>{t('pf.change')}</button></dd>
            {me && <><dt>{t('ui.p.roles')}</dt><dd>{[...new Set(me.roles.map((r: any) => r.role.key))].map((x) => role(String(x))).join(', ')}</dd></>}
            <dt>{t('ui.p.mfa')}</dt><dd>{p.mfaEnabled ? t('ui.p.mfaOn') : t('ui.p.mfaOff')} <Link href="/settings/security" className="btn btn-ghost btn-sm">{t('ui.s.openPage')}</Link></dd>
          </dl>
        </section>
        <section className="card">
          <div className="opt-row"><div className="lb"><b>{t('ui.p.language')}</b></div>
            <div className="seg" role="group" aria-label={t('ui.p.language')}>
              <button type="button" aria-pressed={l === 'si'} onClick={() => l !== 'si' && setLocale('si')} lang="si">සිංහල</button>
              <button type="button" aria-pressed={l === 'en'} onClick={() => l !== 'en' && setLocale('en')} lang="en">English</button>
            </div></div>
          <div className="opt-row"><div className="lb"><b>{t('ui.n.appearance')}</b></div><Link className="btn btn-ghost btn-sm" href="/settings/appearance">{t('ui.s.openPage')}</Link></div>
        </section>
        {change && <ContactChange kind={change} onClose={() => setChange(null)} onDone={() => { setChange(null); reload(); }} />}
      </>)}
    </State>
  );
}
export default function Page() { const t = useT(); return <SettingsShell title={t('ui.s.profile')}><Profile /></SettingsShell>; }
