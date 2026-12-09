'use client';
import { useState } from 'react';
import { Send } from 'lucide-react';
import { t, type Locale } from '@skh/i18n';

/** Website contact form. The institute receives the message by email; the sender gets an acknowledgement. */
export function ContactForm({ locale }: { locale: Locale }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', message: '', website: '' });
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error' | 'limit'>('idle');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('busy');
    try {
      const r = await fetch('/api/v1/public/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) });
      setState(r.ok ? 'sent' : r.status === 429 ? 'limit' : 'error');
      if (r.ok) setF({ name: '', email: '', phone: '', message: '', website: '' });
    } catch { setState('error'); }
  }
  return (
    <form className="panel contact-form stack" onSubmit={submit} aria-labelledby="cf-title" style={{ gap: '.75rem' }}>
      <h3 id="cf-title" style={{ margin: 0 }}>{t(locale, 'web.cfTitle')}</h3>
      <div className="field"><label htmlFor="cf-name">{t(locale, 'web.cfName')}</label><input id="cf-name" required minLength={2} maxLength={80} autoComplete="name" value={f.name} onChange={set('name')} /></div>
      <div className="field"><label htmlFor="cf-email">{t(locale, 'web.cfEmail')}</label><input id="cf-email" type="email" required maxLength={254} autoComplete="email" value={f.email} onChange={set('email')} /></div>
      <div className="field"><label htmlFor="cf-phone">{t(locale, 'web.cfPhone')}</label><input id="cf-phone" type="tel" maxLength={20} autoComplete="tel" value={f.phone} onChange={set('phone')} /></div>
      <div className="field"><label htmlFor="cf-msg">{t(locale, 'web.cfMessage')}</label><textarea id="cf-msg" required minLength={5} maxLength={2000} rows={4} value={f.message} onChange={set('message')} /></div>
      <input type="text" name="website" value={f.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, opacity: 0 }} />
      <button type="submit" className="btn btn-primary" disabled={state === 'busy'}><Send size={16} aria-hidden />{state === 'busy' ? t(locale, 'web.cfSending') : t(locale, 'web.cfSend')}</button>
      <p role="status" aria-live="polite" className={state === 'sent' ? undefined : 'muted'} style={{ margin: 0, minHeight: '1.2em' }}>
        {state === 'sent' ? t(locale, 'web.cfSent') : state === 'error' ? t(locale, 'web.cfError') : state === 'limit' ? t(locale, 'web.cfLimit') : ''}
      </p>
    </form>
  );
}
