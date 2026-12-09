'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, House, Info, Layers, Menu, Phone, UsersRound, X } from 'lucide-react';

const ICONS = { home: House, courses: BookOpen, classes: Layers, teachers: UsersRound, about: Info, contact: Phone } as const;
export type NavLink = { href: string; label: string; icon: keyof typeof ICONS };

/** Desktop link row + phone/tablet drawer. Highlights the current page and adds a shadow once the page scrolls. */
export function SiteNav({ links, menuLabel, closeLabel, children }: { links: NavLink[]; menuLabel: string; closeLabel: string; children?: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    const head = document.querySelector('.sipsara-site-head');
    const on = () => head?.classList.toggle('is-scrolled', window.scrollY > 8);
    on(); window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', esc); document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open]);
  const current = (href: string) => (href === '/' ? path === '/' : !href.includes('#') && path.startsWith(href));
  const items = (onClick?: () => void) => links.map(({ href, label, icon }) => {
    const Icon = ICONS[icon];
    return <Link key={href} href={href} onClick={onClick} aria-current={current(href) ? 'page' : undefined}><Icon size={18} aria-hidden />{label}</Link>;
  });
  return (
    <>
      <nav className="sipsara-primary-nav" aria-label={menuLabel}>{items()}</nav>
      <button type="button" className="site-menu-btn" aria-expanded={open} aria-controls="site-drawer" aria-label={open ? closeLabel : menuLabel} onClick={() => setOpen((x) => !x)}>
        {open ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}
      </button>
      <div className={`site-drawer-backdrop${open ? ' is-open' : ''}`} onClick={() => setOpen(false)} aria-hidden />
      <div id="site-drawer" className={`site-drawer${open ? ' is-open' : ''}`} hidden={!open}>
        <nav aria-label={menuLabel}>{items(() => setOpen(false))}</nav>
        {children && <div className="site-drawer-actions">{children}</div>}
      </div>
    </>
  );
}
