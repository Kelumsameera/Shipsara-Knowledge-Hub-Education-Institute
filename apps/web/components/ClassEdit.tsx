'use client';
import { useState } from 'react';
import { useT, useLocale, pick } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { Dialog, useToast } from '@/components/Ui';

/** Set the monthly fee of a class and whether the public website shows it. Only changed fields are sent. */
export function ClassEditDialog({ cls, onClose, onDone }: { cls: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [fee, setFee] = useState(cls.monthlyFee ? String(cls.monthlyFee / 100) : ''); const [isPublic, setPublic] = useState<boolean>(cls.isPublic);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const valid = /^\d{0,6}(\.\d{1,2})?$/.test(fee.trim());
  const cents = Math.round(Number(fee.trim() || 0) * 100);
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!valid || busy) return;
    setBusy(true); setErr('');
    try {
      const body = { ...(cents !== cls.monthlyFee ? { monthlyFee: cents } : {}), ...(isPublic !== cls.isPublic ? { isPublic } : {}) };
      if (Object.keys(body).length) await api(`/classes/${cls.id}`, { method: 'PATCH', body });
      toast(true, t('dt.saved')); onDone();
    } catch (e2) { setErr(errorMessage(e2, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={`${t('sch.editClass')} · ${pick(cls, 'name', l)}`} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button>
      <button type="submit" form="class-edit" className="btn btn-primary" disabled={busy || !valid}>{t('actions.save')}</button>
    </>}>
      <form id="class-edit" className="stack" onSubmit={save}>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <label>{t('sch.feeRs')}<input inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="1500" aria-invalid={!valid} /></label>
        <p className="muted" style={{ margin: 0 }}>{t('sch.feeHint')}</p>
        <label className="check"><input type="checkbox" checked={isPublic} onChange={(e) => setPublic(e.target.checked)} /> {t('adm.publicHint')}</label>
        {isPublic && !cls.isActive && <p className="alert alert-warn" style={{ margin: 0 }}>{t('sch.inactiveHidden')}</p>}
      </form>
    </Dialog>
  );
}
