'use client';
import { useState } from 'react';
import { Plus, ExternalLink, Ban, Download, Eye, Printer } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { DataTable } from '@/components/DataTable';
import { Dialog, Input, Select, Textarea, useToast } from '@/components/Ui';

const TYPES = ['COURSE_COMPLETION', 'ACHIEVEMENT', 'WORKSHOP', 'PROFESSIONAL'];

function IssueDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(null); const fd = new FormData(e.currentTarget); const v = (k: string) => String(fd.get(k) ?? '').trim();
    setBusy(true);
    try {
      // Resolve the student by exact ID within the user's own scope (the API enforces it again).
      const found = (await api<any[]>(`/students?q=${encodeURIComponent(v('student'))}&pageSize=5`)).data.filter((s) => s.status === 'ACTIVE' || s.status === 'ALUMNI');
      const s = found.find((x) => x.studentNo?.toLowerCase() === v('student').toLowerCase()) ?? (found.length === 1 ? found[0] : null);
      if (!s) { setErr(t('ce.studentNotFound')); setBusy(false); return; }
      await api('/admin/certificates', { method: 'POST', body: { studentId: s.id, type: v('type'), titleEn: v('titleEn'), titleSi: v('titleSi') || null } });
      toast(true, t('ce.issued')); onDone();
    } catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={t('ce.issue')}
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="submit" form="ce-f" className="btn btn-primary" disabled={busy}>{t('ce.issue')}</button></>}>
      <form id="ce-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <Input name="student" label={t('ce.studentPick')} required placeholder="SKH-2026-000001" />
        <Select name="type" label={t('ce.type')} options={TYPES.slice(1).map((x) => [x, t(`ce.types.${x}`)])} />
        <Input name="titleEn" label={t('ce.titleEn')} required minLength={3} maxLength={160} />
        <Input name="titleSi" label={t('ce.titleSi')} maxLength={160} />
      </form>
    </Dialog>
  );
}

function RevokeDialog({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const reason = String(new FormData(e.currentTarget).get('reason') ?? '').trim();
    if (reason.length < 5) { setErr(t('ce.revokeReason')); return; }
    setBusy(true);
    try { await api(`/certificates/${c.id}/revoke`, { method: 'POST', body: { reason } }); toast(true, t('ce.revokedOk')); onDone(); }
    catch (ex) { setErr(errorMessage(ex, t)); setBusy(false); }
  }
  return (
    <Dialog open onClose={onClose} title={`${t('ce.revokeTitle')} · ${c.number}`}
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="submit" form="rv-f" className="btn btn-danger" disabled={busy}>{t('ce.revoke')}</button></>}>
      <form id="rv-f" onSubmit={submit} noValidate>
        {err && <div className="alert alert-bad" role="alert">{err}</div>}
        <p style={{ marginTop: 0 }}><b>{c.titleEn}</b> — {c.student.fullNameEn} ({c.student.studentNo})</p>
        <Textarea name="reason" label={t('ce.revokeReason')} required minLength={5} maxLength={300} />
      </form>
    </Dialog>
  );
}

function CertificatePreview({ c, onClose }: { c: any; onClose: () => void }) {
  const t = useT(); const l = useLocale();
  function print() {
    const w = window.open('', '_blank'); if (!w) return;
    const name = l === 'si' ? c.student.fullNameSi || c.student.fullNameEn : c.student.fullNameEn;
    const title = l === 'si' ? c.titleSi || c.titleEn : c.titleEn;
    w.document.write(`<!doctype html><html><head><title>${c.number}</title><style>@page{size:A4;margin:0}body{margin:0;font-family:Arial,sans-serif}.certificate{width:210mm;height:297mm;box-sizing:border-box;padding:22mm;background:#fffdf8;color:#211831;border:10mm solid #4b087f;outline:2mm solid #d4af37;outline-offset:-15mm;text-align:center}.brand{font-size:24px;font-weight:800;color:#310d70;margin-top:22mm}.eyebrow{font-size:15px;letter-spacing:2px;color:#6a20bd;margin-top:18mm}.title{font-size:32px;font-weight:700;color:#211831;margin-top:20mm}.name{font-size:28px;font-weight:700;color:#310d70;margin-top:20mm}.meta{font-size:13px;color:#5c536a;margin-top:30mm}</style></head><body><main class="certificate"><div class="brand">SIPSARA KNOWLEDGE HUB</div><div class="eyebrow">CERTIFICATE OF ACHIEVEMENT</div><div class="title">${title}</div><div>This certificate is proudly presented to</div><div class="name">${name}</div><div class="meta">Certificate No: ${c.number}<br>Issued: ${new Date(c.issuedAt).toLocaleDateString('en-LK',{timeZone:'Asia/Colombo'})}${c.revokedAt ? '<br>REVOKED' : ''}</div></main><script>window.onload=()=>window.print()</script></body></html>`); w.document.close();
  }
  return <Dialog open onClose={onClose} title={`${t('ui.n.certificates')} · ${c.number}`} footer={<><button className="btn btn-ghost" onClick={onClose}>Close</button><button className="btn btn-primary" onClick={print}><Printer size={15} />Print preview</button></>}>
    <div style={{ background: '#fffdf8', border: '10px solid #4b087f', outline: '2px solid #d4af37', outlineOffset: '-16px', minHeight: 470, padding: '5rem 2rem 3rem', textAlign: 'center', color: '#211831', display: 'grid', alignContent: 'start', gap: '1rem' }}>
      <strong style={{ fontSize: 22, color: '#310d70' }}>SIPSARA KNOWLEDGE HUB</strong>
      <span style={{ letterSpacing: 2, color: '#6a20bd' }}>CERTIFICATE OF ACHIEVEMENT</span>
      <h2 style={{ marginTop: 40 }}>{l === 'si' ? c.titleSi || c.titleEn : c.titleEn}</h2>
      <span>This certificate is proudly presented to</span>
      <h1 style={{ color: '#310d70', margin: 20 }}>{l === 'si' ? c.student.fullNameSi || c.student.fullNameEn : c.student.fullNameEn}</h1>
      <small className="muted">{c.number} · {new Date(c.issuedAt).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' })}</small>
      {c.revokedAt && <span className="chip chip-bad">{t('ce.revoked')}</span>}
    </div>
  </Dialog>;
}

function Certificates() {
  const t = useT(); const l = useLocale(); const me = useMe();
  const [issue, setIssue] = useState(false); const [revoke, setRevoke] = useState<any>(null); const [preview, setPreview] = useState<any>(null); const [k, setK] = useState(0);
  const fmt = (d: string) => new Date(d).toLocaleDateString(l === 'si' ? 'si-LK' : 'en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium' });
  return (<>
    <DataTable id="certs" title={t('ui.n.certificates')} path="/admin/certificates" searchable reloadKey={k}
      filters={[{ key: 'status', label: t('dt.status'), options: [['valid', t('ce.valid')], ['revoked', t('ce.revoked')]] }, { key: 'type', label: t('ce.type'), options: TYPES.map((x) => [x, t(`ce.types.${x}`)]) }]}
      toolbar={can(me, 'certificates.issue') && <button type="button" className="btn btn-primary btn-sm" onClick={() => setIssue(true)}><Plus size={15} aria-hidden />{t('ce.issue')}</button>}
      columns={[
        { key: 'number', header: t('ce.number'), cell: (c) => <code>{c.number}</code>, csv: (c) => c.number },
        { key: 'student', header: t('fin.student'), cell: (c) => <span>{l === 'si' ? c.student.fullNameSi || c.student.fullNameEn : c.student.fullNameEn} <span className="muted">{c.student.studentNo}</span></span>, csv: (c) => `${c.student.fullNameEn} (${c.student.studentNo})` },
        { key: 'title', header: t('ce.title'), cell: (c) => l === 'si' ? c.titleSi || c.titleEn : c.titleEn, csv: (c) => c.titleEn },
        { key: 'type', header: t('ce.type'), cell: (c) => t(`ce.types.${c.type}`), csv: (c) => c.type },
        { key: 'issued', header: t('ath.when'), cell: (c) => fmt(c.issuedAt), csv: (c) => c.issuedAt },
        { key: 'status', header: t('dt.status'), cell: (c) => c.revokedAt ? <span className="chip chip-bad" title={c.revokeReason ?? ''}>{t('ce.revoked')}</span> : <span className="chip chip-ok">{t('ce.valid')}</span>, csv: (c) => c.revokedAt ? 'REVOKED' : 'VALID' },
        { key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (c) => <span className="row" style={{ gap: '.25rem', justifyContent: 'flex-end' }}>
          <button type="button" className="icon-btn" onClick={() => setPreview(c)} aria-label={`Preview ${c.number}`} title="Preview"><Eye size={15} /></button>
          <a className="icon-btn" href={`/verify/${c.verifyCode}`} target="_blank" rel="noopener" aria-label={`${t('ce.verify')} ${c.number}`}><ExternalLink size={15} /></a>
          <a className="icon-btn" href={`/api/v1/admin/certificates/${c.id}/pdf`} aria-label={`Download ${c.number} PDF`} title="Download PDF"><Download size={15} /></a>
          {!c.revokedAt && can(me, 'certificates.revoke') && <button type="button" className="icon-btn" onClick={() => setRevoke(c)} aria-label={`${t('ce.revoke')} ${c.number}`}><Ban size={15} /></button>}
        </span> },
      ]} />
    {issue && <IssueDialog onClose={() => setIssue(false)} onDone={() => { setIssue(false); setK(k + 1); }} />}
    {preview && <CertificatePreview c={preview} onClose={() => setPreview(null)} />}
    {revoke && <RevokeDialog c={revoke} onClose={() => setRevoke(null)} onDone={() => { setRevoke(null); setK(k + 1); }} />}
  </>);
}
export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.certificates')} subtitle={t('ce.hint')}><Certificates /></PortalShell>; }
