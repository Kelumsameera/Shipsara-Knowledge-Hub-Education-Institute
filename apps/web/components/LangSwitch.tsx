'use client';
import { useLocale, setLocale } from '@/lib/i18n';
export function LangSwitch({ className = 'btn btn-ghost btn-sm' }: { className?: string }) {
  const locale = useLocale();
  const other = locale === 'si' ? 'en' : 'si';
  return (
    <button type="button" className={className} onClick={() => setLocale(other)} lang={other} aria-label={other === 'en' ? 'Switch to English' : 'සිංහලට මාරු වන්න'}>
      {other === 'en' ? 'English' : 'සිංහල'}
    </button>
  );
}
