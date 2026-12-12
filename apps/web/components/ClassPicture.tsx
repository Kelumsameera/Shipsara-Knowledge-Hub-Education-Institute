'use client';
import { useState } from 'react';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { ClassBanner } from './ClassBanner';

const W = 1200, H = 800;

/**
 * Makes any picture fit the 3:2 card without cutting off words: the whole picture is kept and a soft copy of it
 * fills the space left over. Also turns large camera photos into a small file.
 */
async function toCard(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H }); const g = canvas.getContext('2d')!;
  const tiny = Object.assign(document.createElement('canvas'), { width: 24, height: 16 }); const tg = tiny.getContext('2d')!;
  const cover = Math.max(24 / img.width, 16 / img.height);
  tg.fillStyle = '#fff'; tg.fillRect(0, 0, 24, 16); // see-through pictures get a white background
  tg.drawImage(img, (24 - img.width * cover) / 2, (16 - img.height * cover) / 2, img.width * cover, img.height * cover);
  g.imageSmoothingQuality = 'high'; g.drawImage(tiny, 0, 0, W, H);
  const fit = Math.min(W / img.width, H / img.height); const w = img.width * fit, h = img.height * fit;
  g.fillStyle = '#fff'; g.fillRect((W - w) / 2, (H - h) / 2, w, h);
  g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  img.close();
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('IMAGE_FAILED'))), 'image/jpeg', 0.88));
}

/** The class card picture as visitors see it, with upload and "use the standard picture". Saved at once. */
export function ClassPicture({ cls, onChange }: { cls: any; onChange: () => void }) {
  const t = useT(); const l = useLocale();
  const [busy, setBusy] = useState(false);
  // Shown next to the buttons: a toast would be hidden behind the open window.
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const say = (ok: boolean, text: string) => setMsg({ ok, text });
  async function upload(file: File) {
    setBusy(true); setMsg(null);
    let card: Blob;
    try { card = await toCard(file); } catch { say(false, t('sch.pictureBad')); setBusy(false); return; }
    const fd = new FormData(); fd.append('file', card, 'class.jpg');
    try { await api(`/classes/${cls.id}/picture`, { method: 'POST', body: fd }); say(true, t('sch.pictureSaved')); onChange(); }
    catch (ex) { say(false, errorMessage(ex, t)); }
    setBusy(false);
  }
  async function reset() {
    setBusy(true); setMsg(null);
    try { await api(`/classes/${cls.id}/picture`, { method: 'DELETE' }); say(true, t('sch.pictureSaved')); onChange(); }
    catch (ex) { say(false, errorMessage(ex, t)); }
    setBusy(false);
  }
  // Like the website, only times that are still running count.
  const now = Date.now();
  const shown = { ...cls, schedules: cls.schedules.filter((s: any) => !s.validUntil || new Date(s.validUntil).getTime() >= now) };
  return (
    <section className="class-picture">
      <div><ClassBanner c={shown} si={l === 'si'} staff /></div>
      <div className="stack" style={{ gap: '.6rem', alignContent: 'start' }}>
        <h3 style={{ margin: 0 }}>{t('sch.picture')}</h3>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="btn btn-primary btn-sm file-btn" aria-disabled={busy}>
            <ImagePlus size={15} aria-hidden />{t('sch.pictureUpload')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
          </label>
          {cls.imageKey && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={reset}><RotateCcw size={15} aria-hidden />{t('sch.pictureReset')}</button>}
        </div>
        {busy && <span className="muted" role="status">{t('web.loading')}</span>}
        {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} style={{ margin: 0 }} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
        <small className="muted">{t('sch.pictureHint')}</small>
      </div>
    </section>
  );
}
