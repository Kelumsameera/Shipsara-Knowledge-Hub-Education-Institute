'use client';
import { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useT } from '@/lib/i18n';
import { LangSwitch } from './LangSwitch';

export function PasswordInput({ label, value, onChange, autoComplete = 'current-password', hint }: { label: string; value: string; onChange: (v: string) => void; autoComplete?: string; hint?: string }) {
  const t = useT(); const id = useId(); const [show, setShow] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required style={{ paddingRight: '7.5rem' }} aria-describedby={hint ? `${id}-h` : undefined} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow((s) => !s)} aria-pressed={show}>{show ? t('actions.hidePassword') : t('actions.showPassword')}</button>
      </div>
      {hint && <div id={`${id}-h`} className="hint">{hint}</div>}
    </div>
  );
}

export function Field({ label, error, hint, ...p }: { label: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} {...p} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined} />
      {hint && !error && <div id={`${id}-h`} className="hint">{hint}</div>}
      {error && <div id={`${id}-e`} className="error" role="alert">{error}</div>}
    </div>
  );
}

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main id="main" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--lavender)', padding: '1.5rem' }}>
      <div className="panel" style={{ width: '100%', maxWidth: 440, padding: '2rem' }}>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
          <Link href="/" aria-label="Sipsara Knowledge Hub"><Image src="/brand/logo.png" alt="Sipsara Knowledge Hub" width={96} height={64} priority /></Link>
          <LangSwitch />
        </div>
        <h1 style={{ fontSize: 'var(--fs-5)' }}>{title}</h1>
        {children}
      </div>
    </main>
  );
}
