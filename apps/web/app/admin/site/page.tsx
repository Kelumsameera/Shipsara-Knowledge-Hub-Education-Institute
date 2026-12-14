'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Trash2, Video } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { calDay } from '@/lib/format';
import { PortalShell } from '@/components/Portal';
import { State, useLoad } from '@/components/Views';
import { Dialog, Input, Textarea, formData, useConfirm, useSubmit, useToast } from '@/components/Ui';
import { siteImage, type GalleryItem, type SiteEvent } from '@/components/SiteContent';

/** Camera photos are several megabytes; the website needs at most 1600 pixels. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file); const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = canvas.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, canvas.width, canvas.height); img.close();
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('IMAGE_FAILED'))), 'image/jpeg', 0.85));
}
type GalleryDraft = { kind: 'PHOTO' | 'VIDEO'; item?: GalleryItem };
type StaffEvent = SiteEvent & { isPublished: boolean };

function Gallery() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm(); const { run, busy, error, setError } = useSubmit();
  const { data, loading, error: failed, reload } = useLoad<GalleryItem[]>('/public/gallery');
  const [draft, setDraft] = useState<GalleryDraft | null>(null);
  const close = () => { setDraft(null); setError(null); };
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = formData(e); const file = new FormData(e.currentTarget).get('file');
    const text = { captionEn: f.captionEn ?? null, captionSi: f.captionSi ?? null };
    let body: unknown = text; let path = `/admin/site/gallery/${draft!.item?.id}`;
    if (!draft!.item && draft!.kind === 'VIDEO') { path = '/admin/site/gallery/video'; body = { ...text, url: f.url }; }
    if (!draft!.item && draft!.kind === 'PHOTO') {
      path = '/admin/site/gallery/photo'; const fd = new FormData();
      try { fd.set('file', await shrink(file as File), 'photo.jpg'); } catch { setError(t('sch.pictureBad')); return; }
      fd.set('permission', 'true'); if (text.captionEn) fd.set('captionEn', text.captionEn); if (text.captionSi) fd.set('captionSi', text.captionSi);
      body = fd;
    }
    if (await run(path, draft!.item ? 'PATCH' : 'POST', body, t('web.saved'))) { close(); reload(); }
  }
  async function act(path: string, init: { method: string; body?: unknown }) { try { await api(path, init); reload(); } catch (e) { toast(false, errorMessage(e, t)); } }
  const label = (g: GalleryItem) => (l === 'si' ? g.captionSi || g.captionEn : g.captionEn || g.captionSi) || t(g.kind === 'VIDEO' ? 'web.galleryVideo' : 'web.galleryPhoto');
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>{t('web.galleryTitle')}</h2>
        <div className="row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setDraft({ kind: 'PHOTO' })}><ImagePlus size={16} aria-hidden />{t('web.addPhoto')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDraft({ kind: 'VIDEO' })}><Video size={16} aria-hidden />{t('web.addVideo')}</button>
        </div></div>
      <State loading={loading && !data} error={failed} empty={!data?.length} emptyText={t('web.galleryNone')}>
        <ul className="site-admin-list">{data?.map((g, i) => (
          <li key={g.id}>
            <img src={g.kind === 'VIDEO' ? `https://i.ytimg.com/vi/${g.youtubeId}/mqdefault.jpg` : siteImage(g)} alt="" loading="lazy" />
            <span>{label(g)}</span>
            <span className="row">
              <button type="button" className="icon-btn" disabled={i === 0} aria-label={`${t('web.moveUp')}: ${label(g)}`} onClick={() => act(`/admin/site/gallery/${g.id}`, { method: 'PATCH', body: { move: 'UP' } })}><ArrowUp size={17} aria-hidden /></button>
              <button type="button" className="icon-btn" disabled={i === data.length - 1} aria-label={`${t('web.moveDown')}: ${label(g)}`} onClick={() => act(`/admin/site/gallery/${g.id}`, { method: 'PATCH', body: { move: 'DOWN' } })}><ArrowDown size={17} aria-hidden /></button>
              <button type="button" className="icon-btn" aria-label={`${t('web.editItem')}: ${label(g)}`} onClick={() => setDraft({ kind: g.kind, item: g })}><Pencil size={17} aria-hidden /></button>
              <button type="button" className="icon-btn" aria-label={`${t('web.removeItem')}: ${label(g)}`} onClick={async () => { if (await ask(t('web.removeAsk', { name: label(g) }))) void act(`/admin/site/gallery/${g.id}`, { method: 'DELETE' }); }}><Trash2 size={17} aria-hidden /></button>
            </span>
          </li>))}</ul>
      </State>
      <Dialog open={!!draft} onClose={close} title={t(draft?.item ? 'web.editItem' : draft?.kind === 'VIDEO' ? 'web.addVideo' : 'web.addPhoto')}>
        <form className="stack" onSubmit={save}>
          {error && <div className="alert alert-bad" role="alert">{error}</div>}
          {!draft?.item && draft?.kind === 'PHOTO' && <Input label={t('web.galleryPhoto')} name="file" type="file" accept="image/png,image/jpeg,image/webp" required />}
          {!draft?.item && draft?.kind === 'VIDEO' && <Input label={t('web.videoUrl')} name="url" type="url" placeholder="https://www.youtube.com/watch?v=…" required />}
          <Input label={`${t('web.caption')} (English)`} id="captionEn" name="captionEn" maxLength={200} defaultValue={draft?.item?.captionEn ?? ''} />
          <Input label={`${t('web.caption')} (සිංහල)`} id="captionSi" name="captionSi" lang="si" maxLength={200} defaultValue={draft?.item?.captionSi ?? ''} />
          {!draft?.item && <label className="check"><input type="checkbox" required /> <span>{t('web.photoPermission')}</span></label>}
          <button className="btn btn-primary" disabled={busy}>{busy ? t('web.sending') : t('actions.save')}</button>
        </form>
      </Dialog>
      {node}
    </section>
  );
}

function Events() {
  const t = useT(); const l = useLocale(); const toast = useToast(); const { ask, node } = useConfirm(); const { run, busy, error, setError } = useSubmit();
  const { data, loading, error: failed, reload } = useLoad<StaffEvent[]>('/admin/site/events');
  const [draft, setDraft] = useState<Partial<StaffEvent> | null>(null);
  const close = () => { setDraft(null); setError(null); };
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { file: _file, ...f } = formData(e); const file = new FormData(e.currentTarget).get('file') as File | null;
    if (f.endsOn && f.endsOn < f.startsOn) { setError(t('web.eventEndError')); return; }
    const saved = await run(draft!.id ? `/admin/site/events/${draft!.id}` : '/admin/site/events', draft!.id ? 'PUT' : 'POST', { ...f, isPublished: f.isPublished === 'on' }, t('web.saved'));
    if (!saved) return;
    if (file?.size) {
      // The event itself is saved by now: keep its id, so trying the picture again does not add a second event.
      setDraft((d) => ({ ...d, id: saved.data.id }));
      let small: Blob;
      try { small = await shrink(file); } catch { setError(t('sch.pictureBad')); reload(); return; }
      const fd = new FormData(); fd.set('file', small, 'event.jpg');
      if (!(await run(`/admin/site/events/${saved.data.id}/picture`, 'POST', fd))) { reload(); return; }
    }
    close(); reload();
  }
  async function remove(e: SiteEvent) {
    if (!(await ask(t('web.removeAsk', { name: e.titleEn })))) return;
    try { await api(`/admin/site/events/${e.id}`, { method: 'DELETE' }); reload(); } catch (x) { toast(false, errorMessage(x, t)); }
  }
  return (
    <section className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>{t('web.eventsTitle')}</h2><button type="button" className="btn btn-primary btn-sm" onClick={() => setDraft({ isPublished: true })}><Plus size={16} aria-hidden />{t('web.addEvent')}</button></div>
      <State loading={loading && !data} error={failed} empty={!data?.length} emptyText={t('web.eventsNone')}>
        <ul className="site-admin-list">{data?.map((e) => (
          <li key={e.id}>
            {e.imageKey ? <img src={`/api/v1/admin/site/events/${e.id}/picture?k=${encodeURIComponent(e.imageKey)}`} alt="" loading="lazy" /> : <span />}
            <span><strong>{l === 'si' ? e.titleSi || e.titleEn : e.titleEn}</strong><br /><small className="muted">{calDay(e.startsOn, l, 'full')}</small> <span className={`chip ${e.isPublished ? 'chip-ok' : 'chip-warn'}`}>{t(e.isPublished ? 'web.shown' : 'web.hiddenDraft')}</span></span>
            <span className="row">
              <button type="button" className="icon-btn" aria-label={`${t('web.editItem')}: ${e.titleEn}`} onClick={() => setDraft(e)}><Pencil size={17} aria-hidden /></button>
              <button type="button" className="icon-btn" aria-label={`${t('web.removeItem')}: ${e.titleEn}`} onClick={() => remove(e)}><Trash2 size={17} aria-hidden /></button>
            </span>
          </li>))}</ul>
      </State>
      <Dialog open={!!draft} onClose={close} title={t(draft?.id ? 'web.editItem' : 'web.addEvent')} wide>
        <form className="stack" onSubmit={save}>
          {error && <div className="alert alert-bad" role="alert">{error}</div>}
          <div className="site-admin-form">
            <Input label={`${t('web.pageTitle')} (English)`} id="titleEn" name="titleEn" minLength={2} maxLength={160} required defaultValue={draft?.titleEn ?? ''} />
            <Input label={`${t('web.pageTitle')} (සිංහල)`} id="titleSi" name="titleSi" lang="si" maxLength={160} defaultValue={draft?.titleSi ?? ''} />
            <Input label={t('web.eventStart')} name="startsOn" type="date" required defaultValue={draft?.startsOn ?? ''} />
            <Input label={t('web.eventEnd')} name="endsOn" type="date" defaultValue={draft?.endsOn ?? ''} />
            <Input label={t('web.eventTime')} name="startTime" type="time" defaultValue={draft?.startTime ?? ''} />
            <Input label={t('web.eventPicture')} id="event-file" name="file" type="file" accept="image/png,image/jpeg,image/webp" />
            <Input label={`${t('web.eventPlace')} (English)`} id="placeEn" name="placeEn" maxLength={160} defaultValue={draft?.placeEn ?? ''} />
            <Input label={`${t('web.eventPlace')} (සිංහල)`} id="placeSi" name="placeSi" lang="si" maxLength={160} defaultValue={draft?.placeSi ?? ''} />
          </div>
          <Textarea label={`${t('web.pageBody')} (English)`} id="textEn" name="textEn" maxLength={4000} defaultValue={draft?.textEn ?? ''} />
          <Textarea label={`${t('web.pageBody')} (සිංහල)`} id="textSi" name="textSi" lang="si" maxLength={4000} defaultValue={draft?.textSi ?? ''} />
          <label className="check"><input type="checkbox" name="isPublished" defaultChecked={!!draft?.isPublished} /> {t('web.publish')}</label>
          <button className="btn btn-primary" disabled={busy}>{busy ? t('web.sending') : t('actions.save')}</button>
        </form>
      </Dialog>
      {node}
    </section>
  );
}

export default function Page() {
  const t = useT();
  return <PortalShell title={t('web.siteAdmin')} subtitle={t('web.siteAdminHint')}><div className="stack" style={{ gap: '1.25rem' }}><Events /><Gallery /></div></PortalShell>;
}
