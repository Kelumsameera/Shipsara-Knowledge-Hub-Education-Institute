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
      <div className="pw with-ic"><Icon name="lock" />
        <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required style={{ paddingRight: '7.5rem' }} aria-describedby={hint ? `${id}-h` : undefined} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow((s) => !s)} aria-pressed={show}>{show ? t('actions.hidePassword') : t('actions.showPassword')}</button>
      </div>
      {hint && <div id={`${id}-h`} className="hint">{hint}</div>}
    </div>
  );
}

export function Field({ label, error, hint, icon, ...p }: { label: string; error?: string; hint?: string; icon?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={icon ? 'with-ic' : undefined}>{icon && <Icon name={icon} />}<input id={id} {...p} aria-invalid={!!error} aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined} /></div>
      {hint && !error && <div id={`${id}-h`} className="hint">{hint}</div>}
      {error && <div id={`${id}-e`} className="error" role="alert">{error}</div>}
    </div>
  );
}

const ICONS: Record<string, string> = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
export function Icon({ name }: { name: keyof typeof ICONS | string }) {
  return <svg className="ic" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[name] ?? ''} /></svg>;
}

/** Branded auth layout: full-bleed photo, large logo, gold-topped card on the open right side. */
export function AuthShell({ title, subtitle, children, wide }: { title: string; subtitle?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <main id="main" className={`auth-shell${wide ? ' auth-wide' : ''}`}>
      <div className="auth-side" style={{ maxWidth: wide ? 760 : 480 }}>
        <div className="auth-top"><LangSwitch /></div>
        <Link href="/" aria-label="Sipsara Knowledge Hub" className="auth-logo"><Image src="/brand/logo.png" alt="Sipsara Knowledge Hub" width={340} height={228} priority /></Link>
        <div className="auth-card">
          <h1>{title}</h1>
          {subtitle && <p className="auth-sub">{subtitle}</p>}
          {children}
        </div>
      </div>
      <style>{`
        .auth-shell{--fg:#202033;--text:#202033;--text-2:#64627A;--muted-fg:#64627A;--card:#fff;--primary:#512DA8;--purple:#512DA8;--purple-deep:#310D70;--lavender:#F5F0FF;--lavender-2:#EAE2FB;--secondary:#F5F0FF;--primary-soft:#EAE2FB;--line:#E2DAF2;--border:#E2DAF2;--ok:#1E7B4F;--ok-bg:#E5F5EC;--warn:#8A5A00;--warn-bg:#FFF4D6;--bad:#B3261E;--bad-bg:#FCE8E6;color:var(--fg);color-scheme:light}
        .auth-shell{min-height:100vh;display:flex;justify-content:center;align-items:center;padding:1.5rem 4vw 1.5rem 46vw;background:url('/brand/login-hero.webp') left center/cover no-repeat fixed,#efe6fb}
        .auth-side{width:100%;display:flex;flex-direction:column;align-items:center}
        .auth-top{align-self:flex-end}
        .auth-logo{display:block;margin-bottom:-.25rem}.auth-logo img{width:clamp(200px,24vw,330px);height:auto;filter:drop-shadow(0 6px 14px rgba(76,29,149,.18))}
        .auth-card{position:relative;width:100%;margin-top:.75rem;background:rgba(255,255,255,.96);border-radius:40px 40px 32px 32px;padding:2rem 2.25rem 1.75rem;box-shadow:0 22px 60px rgba(76,29,149,.22),inset 0 0 0 1px rgba(124,58,237,.12)}.auth-card::before{content:'';position:absolute;inset:-6px -6px auto -6px;height:120px;border:5px solid #f4c430;border-bottom:0;border-radius:44px 44px 0 0;pointer-events:none;-webkit-mask:linear-gradient(#000 30%,transparent);mask:linear-gradient(#000 30%,transparent)}
        .auth-card h1{font-size:clamp(1.4rem,2.2vw,1.9rem);font-weight:800;color:var(--purple,#5b1fa6);text-align:center;margin:0}
        .auth-sub{text-align:center;color:var(--muted,#5f5870);margin:.35rem 0 1.25rem}
        .auth-card input,.auth-card select{border-radius:14px;padding-left:1rem;min-height:48px;border:1.5px solid #d9c9f3;background:#fff}.auth-card input:focus,.auth-card select:focus{border-color:#7c3aed;box-shadow:0 0 0 3px rgba(124,58,237,.15)}
        .auth-card .with-ic{position:relative}
        .auth-card .with-ic .ic{position:absolute;left:1rem;top:50%;transform:translateY(-50%);color:var(--purple,#5b1fa6);pointer-events:none}
        .auth-card .with-ic input{padding-left:2.75rem}
        .auth-card .btn-primary,.auth-card .btn-gold{border-radius:999px;background:linear-gradient(90deg,#4c1d95,#7c3aed);color:#fff;font-weight:700;padding:.85rem 1.25rem}
        .auth-links{display:flex;justify-content:center;flex-wrap:wrap;gap:.5rem 2rem;margin-top:1rem}
        .auth-wide .auth-logo img{width:clamp(140px,12vw,190px)}
        .auth-wide .auth-card{padding:1.5rem 2rem 1.25rem}
        .auth-wide .auth-sub{margin-bottom:.75rem}
        .auth-wide .field{margin-bottom:.6rem}
        .auth-wide .field label{font-size:.9rem;margin-bottom:.25rem}
        .auth-wide input,.auth-wide select{min-height:44px}
        .reg-grid{display:grid;grid-template-columns:1fr 1fr;column-gap:1rem}
        .reg-steps{flex-wrap:nowrap;gap:.4rem;overflow-x:auto}
        .reg-steps .chip{white-space:nowrap;font-size:.8rem;flex:none}
        @media (max-width:520px){.reg-steps{flex-wrap:wrap;overflow:visible}.reg-steps .chip{flex:1 1 calc(50% - .4rem);min-width:0;justify-content:center;text-align:center;white-space:normal;line-height:1.25;padding:.3rem .5rem}}
        .auth-shell.auth-wide{padding-left:40vw}
        @media (max-width:860px){.reg-grid{grid-template-columns:1fr}
          .auth-shell,.auth-shell.auth-wide{display:block;padding:calc(56vw - 30px) .75rem 1.25rem;background:url('/brand/login-hero-small.webp') center top/100% auto no-repeat scroll,linear-gradient(#efe6fb,#f7f2ff)}
          .auth-top{position:absolute;top:.6rem;right:.75rem}
          .auth-top button,.auth-top a{background:rgba(255,255,255,.9)}
          .auth-logo{margin:-38px auto 0;width:max-content}
          .auth-logo img,.auth-wide .auth-logo img{width:120px}
          .auth-card,.auth-wide .auth-card{border-radius:28px;padding:1.25rem 1.1rem 1rem}
          .auth-card::before{inset:-4px -4px auto -4px;border-width:4px;border-radius:30px 30px 0 0}
          .auth-card h1{font-size:1.35rem}
          .auth-sub{font-size:.9rem;margin:.25rem 0 .9rem}
          .field{margin-bottom:.65rem}
          .auth-card input,.auth-card select{min-height:44px}
        }
      `}</style>
    </main>
  );
}
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return <AuthShell title={title} subtitle={subtitle}>{children}</AuthShell>;
}
