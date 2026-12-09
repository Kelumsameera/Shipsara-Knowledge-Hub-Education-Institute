'use client';
import { useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { useToast } from './Ui';

/** Teacher photograph: upload (PNG/JPEG/WebP, max 3 MB), preview and remove. Shown publicly only when the profile is public. */
export function TeacherPhoto({ teacher, onChange }: { teacher: { id: string; photoKey?: string | null }; onChange: () => void }) {
  const t = useT(); const toast = useToast();
  const [key, setKey] = useState(teacher.photoKey ?? null); const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    if (file.size > 3 * 1024 * 1024) { toast(false, t('adm.photoTooBig')); return; }
    const fd = new FormData(); fd.append('file', file); setBusy(true);
    try { const r = await api<{ photoKey: string }>(`/teachers/${teacher.id}/photo`, { method: 'POST', body: fd }); setKey(r.data.photoKey); toast(true, t('dt.saved')); onChange(); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    try { await api(`/teachers/${teacher.id}/photo`, { method: 'DELETE' }); setKey(null); toast(true, t('dt.deleted')); onChange(); }
    catch (ex) { toast(false, errorMessage(ex, t)); }
    setBusy(false);
  }
  return (
    <div className="field" style={{ marginTop: '1rem' }}>
      <span style={{ fontWeight: 600 }}>{t('adm.photo')}</span>
      <div className="row" style={{ gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {key
          ? <img src={`/api/v1/teachers/${teacher.id}/photo?k=${encodeURIComponent(key)}`} alt="" width={84} height={84} style={{ borderRadius: '50%', objectFit: 'cover', border: '3px solid #FFC107' }} />
          : <span className="muted">{t('adm.noPhoto')}</span>}
        <label className="btn btn-ghost btn-sm" aria-disabled={busy}>
          <ImagePlus size={15} aria-hidden />{t('adm.uploadPhoto')}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
        </label>
        {key && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={remove}><Trash2 size={15} aria-hidden />{t('adm.removePhoto')}</button>}
      </div>
      <small className="muted">{t('adm.photoHint')}</small>
    </div>
  );
}
