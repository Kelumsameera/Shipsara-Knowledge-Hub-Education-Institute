'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { password as pwSchema } from '@skh/validation';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { AuthCard, PasswordInput } from '@/components/Forms';

function Reset() {
  const t = useT(); const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState(''); const [done, setDone] = useState(false); const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    const v = pwSchema.safeParse(pw); if (!v.success) return setErr(t(v.error.issues[0].message));
    try { await api('/auth/password/reset', { method: 'POST', body: { token, password: pw } }); setDone(true); }
    catch (ex) { setErr((ex as { code?: string }).code === 'TOKEN_INVALID' ? t('web.inviteInvalid') : errorMessage(ex, t)); }
  }
  return (
    <AuthCard title={t('web.forgotTitle')}>
      {done ? <><div className="alert alert-ok" role="status">{t('web.resetDone')}</div><Link className="btn btn-primary" href="/login">{t('nav.login')}</Link></> : (
        <form onSubmit={submit}>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <PasswordInput label={t('web.newPassword')} value={pw} onChange={setPw} autoComplete="new-password" hint={t('web.passwordHint')} />
          <button className="btn btn-primary" style={{ width: '100%' }}>{t('actions.save')}</button>
        </form>
      )}
    </AuthCard>
  );
}
export default function Page() { return <Suspense><Reset /></Suspense>; }
