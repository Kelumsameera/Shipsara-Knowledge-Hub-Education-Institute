'use client';
import { useState } from 'react';
import { PencilLine } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Select, Textarea, useToast } from '@/components/Ui';
import { useLoad } from '@/components/Views';

const STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE', 'MISSING_CHECKOUT', 'CORRECTED', 'PENDING_VERIFICATION'];
const CORRECTABLE = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'CHECKED_OUT', 'EARLY_DEPARTURE'];
const TONE: Record<string, string> = { PRESENT: 'chip-ok', CHECKED_OUT: 'chip-ok', CHECKED_IN: 'chip-ok', LATE: 'chip-warn', EARLY_DEPARTURE: 'chip-warn', MISSING_CHECKOUT: 'chip-warn', ABSENT: 'chip-bad', PENDING_VERIFICATION: 'chip-warn' };

/** Appends a CORRECTION event through the audited API; the original scans stay in the history. */
function Correct({ r, onClose, onDone }: { r: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget);
    const reason = String(fd.get('reason') ?? '').trim();
    if (reason.length < 3) { setErr(t('ath.reasonHint')); return; }
    setBusy(true);
    try { await api(`/attendance/sessions/${r.sessionId}/correct`, { method: 'POST', body: { studentId: r.studentId, status: fd.get('status'), reason } }); toast(true, t('ath.corrected')); onDone(); }
    catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={t('ath.correctTitle')}
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="submit" form="corr-f" className="btn btn-primary" disabled={busy}>{t('ath.correct')}</button></>}>
      <form id="corr-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <p style={{ marginTop: 0 }}><b>{r.student.fullNameEn}</b> · {r.session.class.code} · <span className={`chip ${TONE[r.status] ?? ''}`}>{t(`attendanceStatus.${r.status}`)}</span></p>
        <Select name="status" label={t('ath.newStatus')} defaultValue={CORRECTABLE.includes(r.status) ? r.status : 'PRESENT'} options={CORRECTABLE.map((s) => [s, t(`attendanceStatus.${s}`)])} />
        <Textarea name="reason" label={t('ath.reason')} placeholder={t('ath.reasonHint')} required minLength={3} maxLength={500} />
      </form>
    </Dialog>
  );
}

function History() {
  const t = useT(); const l = useLocale(); const me = useMe(); const [edit, setEdit] = useState<any>(null); const [k, setK] = useState(0);
  const { data: classes } = useLoad<any[]>('/classes?pageSize=100');
  const fmt = (d?: string | null, time = false) => d ? new Date(d).toLocaleString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', ...(time ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' }) }) : '—';
  const name = (o: any) => l === 'si' ? o.fullNameSi || o.nameSi || o.fullNameEn || o.nameEn : o.fullNameEn ?? o.nameEn;
  const canFix = can(me, 'attendance.correct');
  return (<>
    <DataTable id="att-history" title={t('ui.n.history')} path="/attendance/records" searchable reloadKey={k}
      filters={[{ key: 'status', label: t('dt.status'), options: STATUSES.map((s) => [s, t(`attendanceStatus.${s}`)]) }, { key: 'classId', label: t('nav.classes'), options: (classes ?? []).map((c) => [c.id, `${c.code} · ${name(c)}`]) }]}
      columns={[
        { key: 'when', header: t('ath.session'), cell: (r) => fmt(r.session.startsAt), csv: (r) => r.session.startsAt },
        { key: 'class', header: t('nav.classes'), cell: (r) => `${r.session.class.code} · ${name(r.session.class)}`, csv: (r) => r.session.class.code },
        { key: 'student', header: t('fin.student'), cell: (r) => <span>{name(r.student)} <span className="muted">{r.student.studentNo}</span></span>, csv: (r) => `${r.student.fullNameEn} (${r.student.studentNo})` },
        { key: 'status', header: t('dt.status'), cell: (r) => <span className={`chip ${TONE[r.status] ?? ''}`}>{t(`attendanceStatus.${r.status}`)}</span>, csv: (r) => r.status },
        { key: 'source', header: t('ath.source'), cell: (r) => r.source ? <span className="chip">{r.source === 'MIXED' ? t('ath.sourceMixed') : r.source === 'QR' ? t('ath.sourceQr') : t('ath.sourceManual')}</span> : '—', csv: (r) => r.source ?? '' },
        { key: 'in', header: t('ath.checkIn'), cell: (r) => fmt(r.checkInAt, true), csv: (r) => r.checkInAt ?? '' },
        { key: 'out', header: t('ath.checkOut'), cell: (r) => fmt(r.checkOutAt, true), csv: (r) => r.checkOutAt ?? '', hidden: true },
        { key: 'duration', header: t('ath.duration'), cell: (r) => typeof r.durationMinutes === 'number' ? t('ath.durationMins', { m: r.durationMinutes }) : '—', csv: (r) => r.durationMinutes ?? '' },
        ...(canFix ? [{ key: '_a', header: t('dt.actions'), align: 'end' as const, csv: () => '', cell: (r: any) => <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(r)} aria-label={`${t('ath.correct')} ${r.student.fullNameEn}`}><PencilLine size={14} aria-hidden />{t('ath.correct')}</button> }] : []),
      ]} />
    {edit && <Correct r={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); setK(k + 1); }} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.history')} subtitle={t('ath.historyHint')}><History /></PortalShell>; }
