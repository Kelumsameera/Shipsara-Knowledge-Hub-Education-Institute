'use client';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { pick, useLocale, useT } from '@/lib/i18n';
import { Dialog, useToast } from '@/components/Ui';

interface Found {
  id: string;
  studentNo: string | null;
  fullNameEn: string;
  fullNameSi?: string | null;
}

/** Finds active students and enrolls them in one class without leaving the current screen. */
export function AddToClass({
  classId,
  enrolled,
  onClose,
}: {
  classId: string;
  enrolled: string[];
  /** `added` is true when the class list has changed. */
  onClose: (added: boolean) => void;
}) {
  const t = useT();
  const l = useLocale();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const r = await api<Found[]>(`/students?status=ACTIVE&pageSize=50&q=${encodeURIComponent(q.trim())}`);
        if (current) {
          setFound(r.data);
          setErr('');
        }
      } catch (e) {
        if (current) setErr(errorMessage(e, t));
      }
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q, t]);

  async function add(s: Found) {
    setBusy(s.id);
    setErr('');
    try {
      const r = await api<{ status: string }>(`/students/${s.id}/enrollments`, { method: 'POST', body: { classId } });
      setAdded((prev) => [...prev, s.id]);
      toast(true, t(r.data.status === 'WAITLISTED' ? 'sc.waitlisted' : 'dt.saved'));
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy('');
    }
  }

  const list = (found ?? []).filter((s) => !enrolled.includes(s.id) && !added.includes(s.id));
  return (
    <Dialog
      open
      onClose={() => onClose(added.length > 0)}
      title={t('ath.addStudents')}
      footer={
        <button type="button" className="btn btn-primary" onClick={() => onClose(added.length > 0)}>
          {t('ath.done')}
        </button>
      }
    >
      <div className="stack">
        <p className="muted">{t('ath.addStudentsHint')}</p>
        <label>
          {t('ath.searchStudents')}
          <input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {err && (
          <div className="alert alert-bad" role="alert">
            {err}
          </div>
        )}
        {!found && !err && <p role="status">{t('web.loading')}</p>}
        {found && !list.length && <p role="status">{t('ath.noMatches')}</p>}
        <ul className="add-to-class">
          {list.map((s) => (
            <li key={s.id}>
              <span>
                <b>{pick(s, 'fullName', l)}</b> {s.studentNo}
              </span>
              <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={() => void add(s)}>
                <Plus size={18} aria-hidden />
                {t('ath.add')}
                <span className="sr-only"> {pick(s, 'fullName', l)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
