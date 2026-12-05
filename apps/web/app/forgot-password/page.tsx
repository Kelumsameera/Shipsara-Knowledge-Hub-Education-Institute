'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { AuthCard, Field } from '@/components/Forms';

export default function Forgot() {
  const t = useT(); const [id, setId] = useState(''); const [done, setDone] = useState(false); const [err, setErr] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try { await api('/auth/password/forgot', { method: 'POST', body: { identifier: id } }); setDone(true); } catch (ex) { setErr(errorMessage(ex, t)); }
  }
  return (
    <AuthCard title={t('web.forgotTitle')}>
      {done ? <div className="alert alert-ok" role="status">{t('web.forgotSent')}</div> : (
        <form onSubmit={submit}>
          {err && <div className="alert alert-bad" role="alert">{err}</div>}
          <Field label={t('auth.identifier')} value={id} onChange={(e) => setId(e.target.value)} required autoComplete="username" />
          <button className="btn btn-primary" style={{ width: '100%' }} disabled={id.length < 3}>{t('web.sendLink')}</button>
        </form>
      )}
      <p style={{ marginTop: '1rem' }}><Link href="/login">{t('nav.login')}</Link></p>
    </AuthCard>
  );
}
