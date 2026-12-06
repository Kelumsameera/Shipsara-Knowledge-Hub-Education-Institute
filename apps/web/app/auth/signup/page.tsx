'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { neonAuth } from '@/lib/neon-auth';

export default function NeonSignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    if (!neonAuth) { setMessage('Neon Auth is not configured for this web build.'); return; }
    setBusy(true);
    try {
      const result = await neonAuth.signUp.email({ name, email, password });
      if (result.error) setMessage(result.error.message ?? 'Sign-up failed.');
      else setMessage(`Welcome, ${result.data?.user.name ?? name}. Your account is ready.`);
    } catch { setMessage('Sign-up failed. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <main style={{ maxWidth: 480, margin: '4rem auto', padding: '0 1rem' }}>
      <h1>Create an account</h1>
      <p>Sign up with Neon Auth using your email and a password.</p>
      <form onSubmit={submit} style={{ display: 'grid', gap: 12 }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></label>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" /></label>
        <button type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      {message && <p role="status">{message}</p>}
      <Link href="/login">Back to login</Link>
    </main>
  );
}
