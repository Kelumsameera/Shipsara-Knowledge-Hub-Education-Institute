'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Blocks that slide in when the reader scrolls to them. Long texts (policies, help) are left alone on purpose. */
const TARGETS = [
  'main section > .wrap > h2', 'main section > .wrap > .row:has(> h2)', '.sipsara-home-note',
  'main .grid > .panel', 'main .class-card', 'main .teacher-card', 'main .steps > li', 'main .contact-grid > *', 'main .contact-map', 'main .cms-cta',
  '.site-foot-visit', '.site-foot-grid > *', '.gold-wave-foot',
].join(',');

const still = () => document.documentElement.dataset.motion === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Scroll animation for the public website. The page is complete without it: only blocks still below the screen are
 * hidden, by this script, so nothing flickers and nothing stays hidden when JavaScript is off.
 */
export function SiteMotion() {
  const path = usePathname();
  useEffect(() => {
    if (still() || !('IntersectionObserver' in window)) return;
    const waiting = new Set<HTMLElement>();
    const show = (el: HTMLElement, delay: number | null) => {
      if (!waiting.delete(el)) return;
      io.unobserve(el); el.removeAttribute('data-reveal');
      if (delay === null || still()) return;
      const from = el.matches('.gold-wave-foot') ? { transform: 'scaleY(.35)', transformOrigin: 'bottom' } : { opacity: 0, transform: 'translateY(26px)' };
      const to = el.matches('.gold-wave-foot') ? { transform: 'none', transformOrigin: 'bottom' } : { opacity: 1, transform: 'none' };
      el.animate([from, to], { duration: 620, delay, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
    };
    const io = new IntersectionObserver((entries) => {
      let n = 0;
      for (const e of entries) if (e.isIntersecting) show(e.target as HTMLElement, Math.min(n++, 5) * 80);
      // A jump (link, End key) can pass blocks without showing them: do not leave those hidden above the reader.
      for (const el of [...waiting]) if (el.getBoundingClientRect().bottom < 0) show(el, null);
    }, { rootMargin: '0px 0px -40px 0px' });
    for (const el of document.querySelectorAll<HTMLElement>(TARGETS)) {
      if (el.parentElement?.closest(TARGETS) || el.getBoundingClientRect().top < window.innerHeight) continue;
      el.setAttribute('data-reveal', ''); waiting.add(el); io.observe(el);
    }
    return () => { io.disconnect(); waiting.forEach((el) => el.removeAttribute('data-reveal')); };
  }, [path]);
  return null;
}
