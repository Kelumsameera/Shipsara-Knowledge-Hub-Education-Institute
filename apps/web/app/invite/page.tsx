'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { password as pwSchema } from '@skh/validation';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { AuthCard, PasswordInput } from '@/components/Forms';

function Invite() {
  const t = useT(); const router = useRouter(); const token = useSearchParams().get('token') ?? '';
  const [info, setInfo] = useState<{ displayName: string; loginId: string } | null>(null);
  const [invalid, setInvalid] = useState(false); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/auth/invitation/${encodeURIComponent(token)}`).then((r) => setInfo(r.data)).catch(() => setInvalid(true)); }, [token]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const v = pwSchema.safeParse(pw); if (!v.success) return setErr(t(v.error.issues[0].message));
    if (pw !== pw2) return setErr(t('validation.required'));
    setBusy(true);
    try { await api('/auth/invitation/accept', { method: 'POST', body: { token, password: pw } }); router.replace('/portal'); }
    catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <AuthCard title={t('web.inviteTitle')}>
      {invalid && <div className="alert alert-bad" role="alert">{t('web.inviteInvalid')}</div>}
      {!info && !invalid && <p className="muted">{t('web.loading')}</p>}
      {info && (
        <form onSubmit={submit}>
          <p style={{ fontSize: 'var(--fs-4)', fontWeight: 700 }}>{t('web.hello', { name: info.displayName })}</p>
          <div className="panel-soft" style={{ marginBottom: '1rem' }}>{t('web.inviteLoginId')}: <strong>{info.loginId}</strong></div>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <PasswordInput label={t('web.invitePassword')} value={pw} onChange={setPw} autoComplete="new-password" hint={t('web.passwordHint')} />
          <PasswordInput label={t('actions.confirm')} value={pw2} onChange={setPw2} autoComplete="new-password" />
          <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>{busy ? t('web.loading') : t('web.createAccount')}</button>
        </form>
      )}
    </AuthCard>
  );
}
export default function Page() { return <Suspense><Invite /></Suspense>; }
