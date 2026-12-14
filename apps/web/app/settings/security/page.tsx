'use client';
import { useState } from 'react';
import QRCode from 'qrcode';
import { Monitor, Smartphone } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { SettingsShell } from '@/components/Settings';
import { useSignOut } from '@/components/Portal';
import { useToast } from '@/components/Ui';
import { Field, PasswordInput } from '@/components/Forms';
import { useLoad, State } from '@/components/Views';

function ChangePassword() {
  const t = useT();
  const [current, setCurrent] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg(null);
    if (pw !== pw2) { setMsg({ ok: false, text: t('ui.p.mismatch') }); return; }
    setBusy(true);
    try { await api('/auth/password/change', { method: 'POST', body: { current, password: pw } }); setMsg({ ok: true, text: t('ui.p.changed') }); setCurrent(''); setPw(''); setPw2(''); }
    catch (ex) { setMsg({ ok: false, text: errorMessage(ex, t) }); }
    setBusy(false);
  }
  return (
    <section className="card" aria-labelledby="h-pw">
      <div className="card-h"><h2 id="h-pw">{t('ui.p.change')}</h2></div>
      <form onSubmit={submit} noValidate style={{ maxWidth: 440 }}>
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role="alert">{msg.text}</div>}
        <PasswordInput label={t('ui.p.current')} value={current} onChange={setCurrent} />
        <PasswordInput label={t('ui.p.newPw')} value={pw} onChange={setPw} autoComplete="new-password" />
        <PasswordInput label={t('ui.p.confirm')} value={pw2} onChange={setPw2} autoComplete="new-password" />
        <button className="btn btn-primary" disabled={busy || !current || !pw || !pw2}>{busy ? t('web.loading') : t('ui.p.change')}</button>
      </form>
    </section>
  );
}

function TwoStep() {
  const t = useT();
  const { data, loading, error, reload } = useLoad<{ mfaEnabled: boolean }>('/auth/profile');
  const [pw, setPw] = useState(''); const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const on = !!data?.mfaEnabled;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg(null); setBusy(true);
    try {
      if (on) {
        await api('/auth/mfa/disable', { method: 'POST', body: { password: pw, code } });
        setMsg({ ok: true, text: t('ui.p.mfaDisabled') }); setPw(''); setCode(''); reload();
      } else if (!setup) {
        const r = (await api('/auth/mfa/setup', { method: 'POST', body: { password: pw } })).data;
        setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.otpauth, { margin: 1, width: 200 }) }); setPw('');
      } else {
        await api('/auth/mfa/enable', { method: 'POST', body: { code } });
        setMsg({ ok: true, text: t('ui.p.mfaEnabled') }); setSetup(null); setCode(''); reload();
      }
    } catch (ex) { setMsg({ ok: false, text: errorMessage(ex, t) }); }
    setBusy(false);
  }
  const codeField = <Field label={t('auth.mfaCode')} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />;
  return (
    <section className="card" aria-labelledby="h-mfa">
      <div className="card-h"><h2 id="h-mfa">{t('ui.p.mfa')}</h2><span className="meta">{data ? t(on ? 'ui.p.mfaOn' : 'ui.p.mfaOff') : ''}</span></div>
      <State loading={loading} error={error} empty={false}>
        <form onSubmit={submit} noValidate style={{ maxWidth: 440 }}>
          {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role="alert">{msg.text}</div>}
          {!setup && !on && <p className="muted">{t('ui.p.mfaHint')}</p>}
          {setup ? <>
            <p>{t('ui.p.mfaScan')}</p>
            <img src={setup.qr} alt="" width={200} height={200} style={{ background: '#fff', borderRadius: 8 }} />
            <p className="muted">{t('ui.p.mfaManual')}<br /><code style={{ wordBreak: 'break-all' }}>{setup.secret}</code></p>
            {codeField}
          </> : <>
            <PasswordInput label={t('ui.p.current')} value={pw} onChange={setPw} />
            {on && codeField}
          </>}
          <button className={`btn ${on ? 'btn-danger' : 'btn-primary'}`} disabled={busy || (setup || on ? code.length !== 6 : false) || (!setup && !pw)}>{busy ? t('web.loading') : t(on ? 'ui.p.mfaStop' : setup ? 'ui.p.mfaConfirm' : 'ui.p.mfaStart')}</button>
        </form>
      </State>
    </section>
  );
}

function Sessions() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const signOut = useSignOut();
  const { data, loading, error, reload } = useLoad<any[]>('/auth/sessions');
  const [busy, setBusy] = useState<string | null>(null);
  const when = (d: string) => new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
  const device = (ua?: string | null) => !ua ? t('ui.p.unknownDevice') : /mobile|android|iphone/i.test(ua) ? (ua.match(/Android|iPhone|iPad/)?.[0] ?? 'Mobile') : (ua.match(/Windows|Mac OS X|Linux/)?.[0]?.replace('Mac OS X', 'macOS') ?? 'Desktop') + (ua.match(/Edg|Chrome|Firefox|Safari/)?.[0] ? ` · ${ua.match(/Edg|Chrome|Firefox|Safari/)![0].replace('Edg', 'Edge')}` : '');
  async function revoke(id: string) {
    setBusy(id);
    try { await api(`/auth/sessions/${id}`, { method: 'DELETE' }); toast(true, t('ui.p.revoked')); reload(); }
    catch (e) { toast(false, e instanceof ApiError ? errorMessage(e, t) : t('ui.p.revokeFailed')); }
    setBusy(null);
  }
  async function all() { if (!confirm(t('ui.p.confirmRevokeAll'))) return; await signOut('/auth/logout-all'); }
  return (
    <section className="card" aria-labelledby="h-ses">
      <div className="card-h"><h2 id="h-ses">{t('ui.p.sessions')}</h2><span className="meta">{t('ui.p.sessionsHint')}</span></div>
      <State loading={loading} error={error} empty={!data?.length} emptyText={t('ui.w.nothing')}>
        <ul className="mini">{data?.map((s) => (
          <li key={s.id}>{/mobile|android|iphone/i.test(s.userAgent ?? '') ? <Smartphone size={18} aria-hidden /> : <Monitor size={18} aria-hidden />}
            <span className="grow"><b>{device(s.userAgent)}</b><small>{s.ip ?? '—'} · {t('ui.p.lastUsed', { when: when(s.lastUsedAt ?? s.createdAt) })}</small></span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === s.id} onClick={() => revoke(s.id)}>{t('ui.p.revoke')}</button></li>))}</ul>
      </State>
      <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: '.75rem' }} onClick={all}>{t('ui.p.revokeAll')}</button>
    </section>
  );
}
export default function Page() { const t = useT(); return <SettingsShell title={t('ui.s.security')}><ChangePassword /><TwoStep /><Sessions /></SettingsShell>; }
