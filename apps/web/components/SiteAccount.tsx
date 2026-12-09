'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutDashboard, LogIn, UserPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { homeFor } from '@/components/Portal';

/** Public header actions: signed-in users get a link back to their own dashboard instead of Login/Register. */
export function SiteAccount() {
  const t = useT();
  const [home, setHome] = useState<string | null>(null);
  useEffect(() => {
    // Only ask the API when the portal has marked this browser as signed in, so anonymous visitors cause no extra request.
    let hint = null; try { hint = localStorage.getItem('skh_signed_in'); } catch {}
    if (!hint) return;
    api('/auth/me').then((r) => setHome(homeFor(r.data.activeRole))).catch(() => { try { localStorage.removeItem('skh_signed_in'); } catch {} });
  }, []);
  if (home) return <Link className="btn btn-primary btn-sm" href={home}><LayoutDashboard size={17} aria-hidden />{t('ui.backToDashboard')}</Link>;
  return (
    <>
      <Link className="btn btn-ghost btn-sm" href="/login"><LogIn size={17} aria-hidden />{t('nav.login')}</Link>
      <Link className="btn btn-primary btn-sm" href="/register"><UserPlus size={17} aria-hidden />{t('nav.register')}</Link>
    </>
  );
}
