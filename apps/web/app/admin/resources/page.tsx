'use client';

import { useState } from 'react';
import { Download, FilePlus2, Trash2 } from 'lucide-react';
import { DataTable } from '@/components/DataTable';
import { PortalShell } from '@/components/Portal';
import { Input, useConfirm, useToast } from '@/components/Ui';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';

type Resource = {
  id: string; titleEn: string; titleSi: string | null; category: string | null;
  mimeType: string; sizeBytes: number; createdAt: string;
  lesson: { titleEn: string; section: { course: { titleEn: string } } } | null;
};

function sizeLabel(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ResourceUpload({ onDone }: { onDone: () => void }) {
  const t = useT(); const toast = useToast(); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(null);
    const form = e.currentTarget; // React clears currentTarget once the handler waits for the network.
    try {
      const data = new FormData(form);
      if (!data.get('file')) throw new Error('FILE_REQUIRED');
      await api('/resources', { method: 'POST', body: data });
      form.reset(); toast(true, t('ui.n.resourceUploaded')); onDone();
    } catch (err) { setError(err instanceof Error && err.message === 'FILE_REQUIRED' ? t('validation.required') : errorMessage(err, t)); }
    finally { setBusy(false); }
  }
  return <form className="card form-grid" onSubmit={submit} style={{ marginBottom: '1rem' }}>
    <div className="section-head" style={{ gridColumn: '1 / -1' }}><div><h2><FilePlus2 size={18} aria-hidden />{t('ui.n.resourceUpload')}</h2><p className="muted">{t('ui.n.resourcesHint')}</p></div></div>
    <Input name="titleEn" label={t('ui.n.resourceTitle')} required />
    <Input name="titleSi" label={`${t('ui.n.resourceTitle')} (සිංහල)`} />
    <Input name="category" label={t('ui.n.resourceCategory')} />
    <Input name="file" type="file" label={t('ui.n.resourceFile')} required accept=".pdf,.zip,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp" />
    {error && <div className="alert alert-bad" role="alert" style={{ gridColumn: '1 / -1' }}>{error}</div>}
    <div style={{ gridColumn: '1 / -1' }}><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t('ui.a.saving') : t('ui.n.resourceUpload')}</button></div>
  </form>;
}

export default function Page() {
  const t = useT(); const [reload, setReload] = useState(0); const toast = useToast(); const { ask, node } = useConfirm();
  async function remove(r: Resource) {
    if (!await ask(`${r.titleEn}: ${t('dt.confirmDelete')}`)) return;
    try { await api(`/resources/${r.id}`, { method: 'DELETE' }); toast(true, t('ui.n.resourceDeleted')); setReload((x) => x + 1); }
    catch (e) { toast(false, errorMessage(e, t)); }
  }
  return <PortalShell title={t('ui.n.resources')} subtitle={t('ui.n.resourcesHint')}>
    <ResourceUpload onDone={() => setReload((x) => x + 1)} />
    <DataTable<Resource> id="resources" path="/resources/manage" client reloadKey={reload} columns={[
      { key: 'title', header: t('ui.n.resourceTitle'), sortable: true, csv: (r) => `${r.titleEn} ${r.titleSi ?? ''}`.trim(), cell: (r) => <><b>{r.titleEn}</b>{r.titleSi && <small className="muted" style={{ display: 'block' }}>{r.titleSi}</small>}</> },
      { key: 'category', header: t('ui.n.resourceCategory'), cell: (r) => r.category || '—' },
      { key: 'lesson', header: t('lms.section'), cell: (r) => r.lesson ? `${r.lesson.section.course.titleEn} · ${r.lesson.titleEn}` : '—' },
      { key: 'file', header: t('ui.n.resourceFile'), csv: (r) => r.mimeType, cell: (r) => <span>{r.mimeType}<small className="muted" style={{ display: 'block' }}>{sizeLabel(r.sizeBytes)}</small></span> },
      { key: '_a', header: t('dt.actions'), align: 'end', cell: (r) => <span className="row" style={{ justifyContent: 'flex-end' }}><a className="icon-btn" href={`/api/v1/resources/${r.id}/download`} aria-label={t('ui.n.resourceDownload')} title={t('ui.n.resourceDownload')}><Download size={15} /></a><button className="icon-btn" onClick={() => remove(r)} aria-label={t('dt.delete')} title={t('dt.delete')}><Trash2 size={15} /></button></span> },
    ]} />
    {node}
  </PortalShell>;
}
