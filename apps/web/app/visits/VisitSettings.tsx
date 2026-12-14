'use client';
import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { can, useMe } from '@/components/Portal';
import { type Purpose, type StaffVisit, useVisits } from '@/components/VisitHistory';

type Policy = {
  closingHour: number;
  closingMinute: number;
  minimumStayMinutes: number;
  alertAfterMinutes: number;
  extendedSms: boolean;
};
type Template = { event: string; locale: string; body: string };
const local = (iso: string) => new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(0, 19);

function useSave() {
  const t = useT(),
    [message, set] = useState(''),
    [busy, setBusy] = useState(false);
  async function save(path: string, body: unknown, method = 'POST', done?: () => void) {
    if (busy) return;
    setBusy(true);
    set('');
    try {
      await api(path, { method, body });
      set(t('visits.saved'));
      done?.();
    } catch (e) {
      set(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  }
  return { save, busy, message };
}
export function Correction({ row, close }: { row: StaffVisit; close: () => void }) {
  const t = useT(),
    { save, busy, message } = useSave();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { reason: f.get('reason'), confirm: f.has('confirm') };
    if (f.get('arrival') !== local(row.checkedInAt)) body.checkedInAt = f.get('arrival') + '+05:30';
    if (f.get('departure')) body.checkedOutAt = f.get('departure') + '+05:30';
    void save('/visits/' + row.id + '/correct', body, 'POST', close);
  }
  return (
    <form className="visit-ticket stack" onSubmit={submit}>
      <b>
        {t('visits.correct')} · {row.student.studentNo}
      </b>
      <div className="visit-fields">
        <label>
          {t('visits.arrival')}
          <input required name="arrival" type="datetime-local" step="1" defaultValue={local(row.checkedInAt)} />
        </label>
        <label>
          {t('visits.departure')}
          <input
            name="departure"
            type="datetime-local"
            step="1"
            defaultValue={row.checkedOutAt ? local(row.checkedOutAt) : ''}
          />
        </label>
        <label>
          {t('visits.reason')}
          <input name="reason" required minLength={3} maxLength={500} />
        </label>
      </div>
      <label>
        <input type="checkbox" required name="confirm" /> {t('visits.confirm')}
      </label>
      <div className="row">
        <button className="btn btn-primary" disabled={busy}>
          {t('visits.save')}
        </button>
        <button type="button" className="btn btn-ghost" onClick={close}>
          {t('visits.cancel')}
        </button>
        <span role="status">{message}</span>
      </div>
    </form>
  );
}
function PolicyPanel() {
  const t = useT(),
    { save, busy, message } = useSave();
  const policy = useVisits<Record<string, Policy>>('/admin/settings'),
    cfg = policy.data?.['settings.visits'];
  const templates = useVisits<Template[]>('/visits/templates');
  if (policy.failed || templates.failed) return <p role="alert">{t('visits.failed')}</p>;
  if (!cfg) return <p>{t('web.loading')}</p>;
  return (
    <section className="panel stack">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const [closingHour, closingMinute] = String(f.get('time')).split(':').map(Number);
          void save(
            '/admin/settings/settings.visits',
            {
              closingHour,
              closingMinute,
              extendedSms: f.has('sms'),
              autoCloseMissing: false,
              minimumStayMinutes: Number(f.get('min')),
              alertAfterMinutes: Number(f.get('delay')),
            },
            'PUT',
          );
        }}
      >
        <div className="visit-fields">
          <label>
            {t('visits.closing')}
            <input
              required
              type="time"
              name="time"
              defaultValue={[cfg.closingHour, cfg.closingMinute].map((n) => String(n).padStart(2, '0')).join(':')}
            />
          </label>
          <label>
            {t('visits.stay')}
            <input required name="min" type="number" min={0} max={120} defaultValue={cfg.minimumStayMinutes} />
          </label>
          <label>
            {t('visits.delay')}
            <input required name="delay" type="number" min={0} max={720} defaultValue={cfg.alertAfterMinutes} />
          </label>
        </div>
        <label>
          <input type="checkbox" name="sms" defaultChecked={cfg.extendedSms} /> {t('visits.extended')}
        </label>
        <button className="btn btn-primary" disabled={busy}>
          {t('visits.save')}
        </button>
      </form>
      <h2>{t('visits.templates')}</h2>
      <code>{'{{studentName}} · {{time}} · {{purpose}}'}</code>
      {templates.data?.map((item) => (
        <form
          key={item.event + item.locale}
          onSubmit={(e) => {
            e.preventDefault();
            void save('/visits/templates', { ...item, body: new FormData(e.currentTarget).get('body') });
          }}
        >
          <label>
            {t('notificationTitles.' + item.event)} · {item.locale === 'si' ? 'සිංහල' : 'English'}
            <textarea required name="body" maxLength={480} rows={3} defaultValue={item.body} />
          </label>
          <button className="btn btn-ghost" disabled={busy}>
            {t('visits.save')}
          </button>
        </form>
      ))}
      <span role="status">{message}</span>
    </section>
  );
}
export function VisitSettings({ types, refresh }: { types: Purpose[]; refresh: () => void }) {
  const me = useMe(),
    t = useT(),
    { save, busy, message } = useSave();
  return (
    <>
      <section className="panel stack">
        {[undefined, ...types].map((p) => (
          <form
            className="visit-fields"
            key={p?.id ?? 'new'}
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              void save(
                '/visits/types' + (p ? '/' + p.id : ''),
                {
                  ...(!p ? { code: f.get('code') } : {}),
                  nameEn: f.get('en'),
                  nameSi: f.get('si'),
                  isActive: f.has('active'),
                },
                p ? 'PATCH' : 'POST',
                () => {
                  if (!p) form.reset();
                  refresh();
                },
              );
            }}
          >
            {!p && (
              <label>
                {t('visits.code')}
                <input name="code" required pattern="[A-Za-z0-9_]{2,40}" />
              </label>
            )}
            <label>
              English
              <input required minLength={2} name="en" defaultValue={p?.nameEn} />
            </label>
            <label>
              සිංහල
              <input required minLength={2} name="si" defaultValue={p?.nameSi} />
            </label>
            <label>
              <input type="checkbox" defaultChecked={p?.isActive ?? true} name="active" /> {t('visits.active')}
            </label>
            <button className="btn btn-ghost" disabled={busy}>
              {t(p ? 'visits.save' : 'visits.add')}
            </button>
          </form>
        ))}
        <span role="status">{message}</span>
      </section>
      {can(me, 'settings.manage') && <PolicyPanel />}
    </>
  );
}
