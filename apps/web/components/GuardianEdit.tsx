'use client';
import { useEffect, useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { Dialog, useToast } from '@/components/Ui';

const RELATIONS = ['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'];

/** Edit a parent/guardian. If they have a portal account, its name, phone and email are updated too. */
export function GuardianEditDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [g, setG] = useState<any>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [rel, setRel] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    api<any>(`/admin/guardians/${id}`).then((r) => {
      setG(r.data);
      setF({ fullName: r.data.fullName ?? '', phone: r.data.phone ?? '', email: r.data.email ?? '', nic: r.data.nic ?? '', address: r.data.address ?? '' });
      setRel(Object.fromEntries(r.data.students.map((s: any) => [s.id, s.relation])));
    }).catch((e) => setErr(errorMessage(e, t)));
  }, [id, t]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function save() {
    setBusy(true); setErr('');
    try {
      const body: Record<string, unknown> = {};
      for (const k of ['fullName', 'phone', 'email', 'nic', 'address']) if ((f[k] ?? '') !== (g[k] ?? '')) body[k] = f[k].trim();
      const links = g.students.filter((s: any) => rel[s.id] !== s.relation);
      if (Object.keys(body).length || links.length === 0) {
        if (Object.keys(body).length) await api(`/admin/guardians/${id}`, { method: 'PATCH', body });
      }
      for (const s of links) await api(`/admin/guardians/${id}`, { method: 'PATCH', body: { relation: { linkId: s.id, value: rel[s.id] } } });
      toast(true, t('dt.saved')); onDone();
    } catch (e) { setErr(errorMessage(e, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={t('ge.title')} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button>
      <button type="button" className="btn btn-primary" disabled={busy || !g || (f.fullName ?? '').trim().length < 2 || !(f.phone ?? '').trim()} onClick={() => void save()}>{t('actions.save')}</button>
    </>}>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {!g ? <p className="muted" aria-busy="true">{t('web.loading')}</p> : (<>
        {g.userId && <p className="muted" style={{ marginTop: 0 }}>{t('ge.accountNote')}</p>}
        <div className="form-grid">
          <label>{t('st.guardianName')} *<input value={f.fullName} onChange={set('fullName')} required maxLength={120} /></label>
          <label>{t('st.guardianPhone')} *<input type="tel" inputMode="tel" placeholder="07X XXX XXXX" value={f.phone} onChange={set('phone')} required /></label>
          <label>{t('ui.p.email')}<input type="email" value={f.email} onChange={set('email')} maxLength={200} /></label>
          <label>{t('ge.nic')}<input value={f.nic} onChange={set('nic')} maxLength={12} /></label>
          <label style={{ gridColumn: '1 / -1' }}>{t('ge.address')}<textarea rows={2} value={f.address} onChange={set('address')} maxLength={300} /></label>
        </div>
        {g.students.length > 0 && <>
          <h3 style={{ fontSize: '1rem', marginBottom: '.25rem' }}>{t('adm.children')}</h3>
          <div className="form-grid">
            {g.students.map((s: any) => (
              <label key={s.id}>{(l === 'si' ? s.student.fullNameSi || s.student.fullNameEn : s.student.fullNameEn) + (s.student.studentNo ? ` (${s.student.studentNo})` : '')}
                <select value={rel[s.id]} onChange={(e) => setRel((x) => ({ ...x, [s.id]: e.target.value }))}>{RELATIONS.map((r) => <option key={r} value={r}>{t(`st.rel${r}`)}</option>)}</select>
              </label>))}
          </div>
        </>}
      </>)}
    </Dialog>
  );
}
