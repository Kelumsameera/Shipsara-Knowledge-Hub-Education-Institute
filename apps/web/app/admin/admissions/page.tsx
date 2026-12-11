'use client';
import { useState } from 'react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell } from '@/components/Portal';
import { useLoad, State } from '@/components/Views';
import { fmtDate } from '@/lib/format';

function Admissions() {
  const t = useT(); const l = useLocale();
  const { data, loading, error, reload } = useLoad<any[]>('/students?status=APPLICANT&pageSize=50');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [detail, setDetail] = useState<any>(null);
  async function approve(id: string) {
    if (!confirm(t('web.approve') + '?')) return;
    try { const r = await api(`/students/${id}/approve`, { method: 'POST' }); setMsg({ ok: true, text: t('web.approvedAs', { no: r.data.studentNo }) }); setDetail(null); reload(); }
    catch (e) { setMsg({ ok: false, text: errorMessage(e, t) }); }
  }
  async function reject(id: string) {
    const reason = prompt(t('web.rejectReason')); if (!reason || reason.trim().length < 3) return;
    try { await api(`/students/${id}/reject`, { method: 'POST', body: { reason } }); setDetail(null); reload(); } catch (e) { setMsg({ ok: false, text: errorMessage(e, t) }); }
  }
  return (
    <div className="stack">
      {msg && <div role="status" className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`}>{msg.text}</div>}
      <div className="panel">
        <State loading={loading} error={error} empty={!data?.length} emptyText={t('web.noApplicants')}>
          <ul className="list">{data?.map((s) => (
            <li key={s.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span><strong>{s.fullNameEn}</strong> {s.fullNameSi && <span lang="si">({s.fullNameSi})</span>} <span className="muted">· {fmtDate(s.createdAt, l)}</span></span>
                <span className="row">
                  <button className="btn btn-ghost btn-sm" onClick={async () => setDetail(detail?.id === s.id ? null : (await api(`/students/${s.id}`)).data)}>{t('web.viewAll')}</button>
                  <button className="btn btn-primary btn-sm" onClick={() => approve(s.id)}>{t('web.approve')}</button>
                  <button className="btn btn-danger btn-sm" onClick={() => reject(s.id)}>{t('web.reject')}</button>
                </span>
              </div>
              {detail?.id === s.id && (
                <dl className="panel-soft" style={{ marginTop: '.75rem' }}>
                  <dt className="muted">{t('web.dob')}</dt><dd>{detail.dateOfBirth?.slice(0, 10)} · {detail.school ?? '—'} · {detail.grade?.nameEn ?? '—'}</dd>
                  <dt className="muted">{t('web.regGuardian')}</dt><dd>{detail.guardians?.map((g: any) => `${g.guardian.fullName} (${g.relation}) ${g.guardian.phone}`).join(', ')}</dd>
                  <dt className="muted">{t('web.regClasses')}</dt><dd>{detail.enrollments?.map((e: any) => `${e.class.nameEn} [${e.status}]`).join(', ') || '—'}</dd>
                </dl>
              )}
            </li>))}</ul>
        </State>
      </div>
    </div>
  );
}
export default function Page() { const t = useT(); return <PortalShell title={t('web.admissions')} help="admissions.review"><Admissions /></PortalShell>; }
