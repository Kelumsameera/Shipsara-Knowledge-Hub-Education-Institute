'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useT } from '@/lib/i18n';
import { api, ApiError, errorMessage } from '@/lib/api';
import { AuthCard, Field, PasswordInput } from '@/components/Forms';

function Login() {
  const t = useT(); const router = useRouter(); const next = useSearchParams().get('next');
  const [identifier, setId] = useState(''); const [password, setPw] = useState(''); const [mfaCode, setMfa] = useState('');
  const [needMfa, setNeedMfa] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api('/auth/login', { method: 'POST', body: { identifier, password, ...(needMfa ? { mfaCode } : {}) } });
      router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/portal');
    } catch (ex) {
      if (ex instanceof ApiError && ex.code === 'MFA_REQUIRED') { setNeedMfa(true); setBusy(false); return; }
      setErr(ex instanceof ApiError && ex.status === 429 ? t('auth.locked') : errorMessage(ex, t)); setBusy(false);
    }
  }
  return (
    <AuthCard title={t('auth.title')} subtitle={t('auth.subtitle')}>
      <form onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <Field label={t('auth.identifier')} value={identifier} onChange={(e) => setId(e.target.value)} icon="user" autoComplete="username" required inputMode="email" />
        <PasswordInput label={t('auth.password')} value={password} onChange={setPw} />
        {needMfa && <Field label={t('auth.mfaCode')} value={mfaCode} onChange={(e) => setMfa(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />}
        <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy || !identifier || !password}>{busy ? t('web.loading') : t('nav.login')}</button>
      </form>
      <div className="auth-links"><Link href="/forgot-password">{t('auth.forgot')}</Link><Link href="/register">{t('web.registerNow')}</Link></div>
    </AuthCard>
  );
}
export default function Page() { return <Suspense><Login /></Suspense>; }
