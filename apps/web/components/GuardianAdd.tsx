'use client';
import { useEffect, useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { Dialog, useToast } from '@/components/Ui';

const RELATIONS = ['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'];

/** Add a parent/guardian to a registered student, optionally sending them a portal invitation. */
export function GuardianAddDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [f, setF] = useState<Record<string, string>>({ fullName: '', phone: '', email: '', nic: '', address: '', relation: 'MOTHER' });
  const [invite, setInvite] = useState(false);
  const [q, setQ] = useState(''); const [found, setFound] = useState<any[] | null>(null); const [student, setStudent] = useState<any>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    if (student) return;
    let live = true;
    const timer = setTimeout(() => {
      api<any[]>(`/students?status=ACTIVE&pageSize=10&q=${encodeURIComponent(q.trim())}`).then((r) => { if (live) setFound(r.data); }).catch((e) => { if (live) setErr(errorMessage(e, t)); });
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [q, student, t]);
  const label = (s: any) => `${l === 'si' ? s.fullNameSi || s.fullNameEn : s.fullNameEn}${s.studentNo ? ` (${s.studentNo})` : ''}`;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save() {
    setBusy(true); setErr('');
    try {
      const body: Record<string, unknown> = { fullName: f.fullName.trim(), phone: f.phone.trim(), relation: f.relation, studentId: student.id, invite };
      for (const k of ['email', 'nic', 'address']) if (f[k].trim()) body[k] = f[k].trim();
      const r = await api<any>('/admin/guardians', { method: 'POST', body });
      toast(true, r.data.existing ? t('ge.linkedExisting', { name: r.data.fullName }) : t('ge.added')); onDone();
    } catch (e) { setErr(errorMessage(e, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={t('ge.add')} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button>
      <button type="button" className="btn btn-primary" disabled={busy || !student || f.fullName.trim().length < 2 || !f.phone.trim()} onClick={() => void save()}>{t('ge.add')}</button>
    </>}>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {student ? <p><b>{t('ge.child')}:</b> {label(student)} <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStudent(null)}>{t('ge.changeChild')}</button></p> : <>
        <label>{t('ge.child')} *<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ge.childSearch')} /></label>
        <div className="stack" style={{ gap: '.25rem', margin: '.5rem 0', maxHeight: 180, overflowY: 'auto' }}>
          {found?.length === 0 && <p className="muted" style={{ margin: 0 }}>{t('ge.noChild')}</p>}
          {(found ?? []).map((s) => <button key={s.id} type="button" className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }} onClick={() => setStudent(s)}>{label(s)}</button>)}
        </div>
      </>}
      <div className="form-grid">
        <label>{t('st.guardianName')} *<input value={f.fullName} onChange={set('fullName')} required maxLength={120} /></label>
        <label>{t('ge.relation')} *<select value={f.relation} onChange={set('relation')}>{RELATIONS.map((r) => <option key={r} value={r}>{t(`st.rel${r}`)}</option>)}</select></label>
        <label>{t('st.guardianPhone')} *<input type="tel" inputMode="tel" placeholder="07X XXX XXXX" value={f.phone} onChange={set('phone')} required /></label>
        <label>{t('ui.p.email')}<input type="email" value={f.email} onChange={set('email')} maxLength={200} /></label>
        <label>{t('ge.nic')}<input value={f.nic} onChange={set('nic')} maxLength={12} /></label>
        <label style={{ gridColumn: '1 / -1' }}>{t('ge.address')}<textarea rows={2} value={f.address} onChange={set('address')} maxLength={300} /></label>
      </div>
      <label className="row" style={{ gap: '.5rem', marginTop: '.75rem' }}><input type="checkbox" style={{ width: 'auto', minHeight: 0 }} checked={invite} onChange={(e) => setInvite(e.target.checked)} />{t('ge.invite')}</label>
    </Dialog>
  );
}
