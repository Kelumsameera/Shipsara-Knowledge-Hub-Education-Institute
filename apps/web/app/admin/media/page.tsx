'use client';

import { Trash2 } from 'lucide-react';
import { DataTable } from '@/components/DataTable';
import { PortalShell } from '@/components/Portal';
import { useConfirm, useToast } from '@/components/Ui';
import { api, errorMessage } from '@/lib/api';
import { useT } from '@/lib/i18n';

type Media = { id: string; mimeType: string; sizeBytes: number | null; status: string; createdAt: string; lesson: { titleEn: string; section: { titleEn: string; course: { titleEn: string; slug: string } } } | null };
function sizeLabel(bytes: number | null) { if (bytes == null) return '—'; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / 1048576).toFixed(1)} MB`; }

export default function Page() {
  const t = useT(); const toast = useToast(); const { ask, node } = useConfirm();
  async function remove(r: Media) {
    if (!await ask(`${t('dt.confirmDelete')} ${r.lesson?.titleEn ?? r.id}?`)) return;
    try { await api(`/media/${r.id}`, { method: 'DELETE' }); toast(true, t('ui.n.mediaDeleted')); window.location.reload(); }
    catch (e) { toast(false, errorMessage(e, t)); }
  }
  return <PortalShell title={t('ui.n.media')} subtitle={t('ui.n.mediaHint')}>
    <DataTable<Media> id="media" path="/media/manage" columns={[
      { key: 'course', header: t('ui.n.mediaCourse'), sortable: true, cell: (r) => r.lesson?.section.course.titleEn || '—' },
      { key: 'lesson', header: t('ui.n.mediaLesson'), sortable: true, cell: (r) => r.lesson?.titleEn || '—' },
      { key: 'file', header: t('ui.n.resourceFile'), cell: (r) => <span>{r.mimeType}<small className="muted" style={{ display: 'block' }}>{sizeLabel(r.sizeBytes)}</small></span> },
      { key: 'status', header: t('ui.n.mediaStatus'), cell: (r) => r.status },
      { key: 'createdAt', header: t('dt.createdOn'), sortable: true, cell: (r) => new Date(r.createdAt).toLocaleDateString() },
      { key: '_a', header: t('dt.actions'), align: 'end', cell: (r) => <button className="icon-btn" onClick={() => remove(r)} aria-label={t('dt.delete')} title={t('dt.delete')}><Trash2 size={15} /></button> },
    ]} />
    {node}
  </PortalShell>;
}
