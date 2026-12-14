import { RefreshCw } from 'lucide-react';
import { t, type Locale } from '@skh/i18n';

/** Shown when the server could not be asked. Reloading the page is the retry, so it works without JavaScript. */
export function LoadProblem({ locale }: { locale: Locale }) {
  return (
    <div className="alert alert-warn load-problem" role="alert">
      <span>{t(locale, 'web.loadProblem')}</span>
      <a className="btn btn-ghost btn-sm" href=""><RefreshCw size={16} aria-hidden />{t(locale, 'actions.retry')}</a>
    </div>
  );
}
