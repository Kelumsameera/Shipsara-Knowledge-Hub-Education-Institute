'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { homeFor } from '@/components/Portal';
/** Role-based redirect after login. */
export default function PortalRedirect() {
  const router = useRouter();
  useEffect(() => { api('/auth/me').then((r) => router.replace(homeFor(r.data.activeRole))).catch(() => router.replace('/login')); }, [router]);
  return <main id="main" style={{ padding: '2rem' }} aria-busy="true">…</main>;
}
