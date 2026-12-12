'use client';

import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { CreditCard, Download, Eye, FileArchive, Pencil, Printer, RotateCcw } from 'lucide-react';
import { useLocale, useT } from '@/lib/i18n';
import { api, errorMessage, fetchPrivateDataUrl, resolvePrivateImageMap } from '@/lib/api';
import { PortalShell, useMe, can } from '@/components/Portal';
import { ArtworkImage } from '@/components/ArtworkImage';
import { DataTable } from '@/components/DataTable';
import { Dialog, useToast } from '@/components/Ui';
import { cardToPng, saveBlob } from '@/lib/cardPng';
import { zipBlobs } from '@/lib/zip';
import { cardElementText, hiddenCardFields } from '@skh/config/src/cardFields';

type Student = { id: string; studentNo: string | null; fullNameEn: string; fullNameSi: string | null; preferredName: string | null; branch: { id?: string; name: string; nameSi: string | null }; grade: { nameEn: string; nameSi: string | null } | null };
type CardElement = { kind: string; x: number; y: number; w: number; h: number; text?: string; binding?: string; assetId?: string; assetUrl?: string; objectFit?: 'cover' | 'contain'; color?: string; background?: string; fontSize?: number; fontWeight?: number; borderWidth?: number; opacity?: number; rotation?: number; fontFamily?: string; textAlign?: 'left' | 'center' | 'right' };
type CardTemplate = { name: string; branchId: string | null; isDefault: boolean; status: string; widthMm: number; heightMm: number; definition: { elements: CardElement[]; backElements?: CardElement[]; background?: string } };

function esc(v: unknown) { return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
function safeNumber(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}
function safeColor(value: unknown, fallback: string) {
  return typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
}
/** Real-card text for an element: bound fields use live student data and never the design sample text. */
function fieldText(el: { binding?: string; text?: string }, student: any, locale: string, definition: unknown) {
  return cardElementText(el, student?.cardData ?? { fullNameEn: student?.fullNameEn ?? '' }, locale, hiddenCardFields(definition));
}
function chooseCardTemplate(templates: CardTemplate[], branchId?: string) {
  const published = templates.filter((item) => item.status === 'PUBLISHED');
  const local = published.filter((item) => item.branchId === branchId);
  return local.find((item) => item.isDefault) ?? local[0]
    ?? published.find((item) => item.branchId === null && item.isDefault)
    ?? published.find((item) => item.name === 'Sipsara Branded Student ID - Horizontal')
    ?? published.find((item) => item.branchId === null)
    ?? null;
}
function printTemplateElements(
  student: any,
  template: CardTemplate,
  locale: string,
  artworkUnavailableLabel: string,
  side: 'front' | 'back' = 'front',
  resolvedImages?: Map<string, string>,
) {
  const width = safeNumber(template.widthMm, 85.6, 20, 200);
  const height = safeNumber(template.heightMm, 53.98, 20, 200);
  const elements = side === 'front' ? template.definition.elements : template.definition.backElements ?? [];
  return `<article class="card template-card" style="width:${width}mm;height:${height}mm;background:${safeColor(template.definition.background, '#FFFFFF')}">${elements.map((e) => {
    const x = safeNumber(e.x, 0, 0, width), y = safeNumber(e.y, 0, 0, height);
    const w = safeNumber(e.w, 10, 0, width), h = safeNumber(e.h, 10, 0, height);
    const fontFamily = ['Arial, sans-serif', 'Georgia, serif', 'sans-serif', 'serif'].includes(e.fontFamily ?? '') ? e.fontFamily : 'Arial, sans-serif';
    const textAlign = ['left', 'center', 'right'].includes(e.textAlign ?? '') ? e.textAlign : 'left';
    const style = `left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm;color:${safeColor(e.color, '#211831')};background:${safeColor(e.background, 'transparent')};font-size:${safeNumber(e.fontSize, 10, 5, 120)}px;font-weight:${safeNumber(e.fontWeight, 500, 100, 900)};font-family:${fontFamily};text-align:${textAlign};border:${safeNumber(e.borderWidth, 0, 0, 12)}px solid ${safeColor(e.color, '#512DA8')};opacity:${safeNumber(e.opacity, 1, 0, 1)};transform:rotate(${safeNumber(e.rotation, 0, -360, 360)}deg)`;
    if (e.kind === 'qr') return `<img class="element" style="${style};object-fit:contain" src="${student.qrImage}" alt="Secure student QR">`;
    if (e.kind === 'photo' && !e.assetUrl) {
      const photoSrc = student.photoUrl ? (resolvedImages ? resolvedImages.get(student.photoUrl) : student.photoUrl) : '';
      return `<div class="element photo-element" style="${style};display:grid;place-items:center"><span>Student photo</span>${photoSrc ? `<img src="${esc(photoSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" onerror="this.remove()">` : ''}</div>`;
    }
    if ((e.kind === 'image' || e.kind === 'logo' || e.kind === 'photo') && e.assetUrl) {
      const assetSrc = resolvedImages ? resolvedImages.get(e.assetUrl) : e.assetUrl;
      if (!assetSrc) return `<span class="element artwork-unavailable" style="${style};display:grid">${esc(artworkUnavailableLabel)}</span>`;
      return `<img class="element" style="${style};object-fit:${e.objectFit ?? 'contain'}" src="${esc(assetSrc)}" alt="${esc(e.text || 'Card artwork')}" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span class="element artwork-unavailable" style="${style};display:none">${esc(artworkUnavailableLabel)}</span>`;
    }
    if (e.kind === 'logo') return `<div class="element" style="${style}">${esc(e.text || 'SIPSARA KNOWLEDGE HUB')}</div>`;
    const text = fieldText(e, student, locale, template.definition);
    return `<div class="element" style="${style}">${esc(text).replace(/\n/g, '<br>')}</div>`;
  }).join('')}</article>`;
}

/** One side of a card as shown on screen. The preview and both PNG downloads use this, so they always look the same. */
function CardFace({ card, qrImage, template: previewTemplate, side, faceRef, onArtworkUnavailable }: { card: any; qrImage: string; template: CardTemplate | null; side: 'front' | 'back'; faceRef?: Ref<HTMLDivElement>; onArtworkUnavailable?: () => void }) {
  const t = useT(); const l = useLocale();
  return (
        <div className="idcard-zoom"><div ref={faceRef} style={{
          width: `${safeNumber(previewTemplate?.widthMm, 85.6, 20, 200)}mm`,
          aspectRatio: `${safeNumber(previewTemplate?.widthMm, 85.6, 20, 200)} / ${safeNumber(previewTemplate?.heightMm, 53.98, 20, 200)}`,
          border: '1px solid #d8c5f4',
          borderRadius: '4mm',
          padding: previewTemplate ? 0 : '4mm',
          display: 'flex',
          alignItems: 'center',
          gap: '4mm',
          color: '#24104f',
          background: safeColor(previewTemplate?.definition.background, '#FFFFFF'),
          boxShadow: '0 8px 26px rgba(33,24,49,.16)',
          position: 'relative',
          overflow: 'hidden',
        }}>
          {previewTemplate ? (side === 'front' ? previewTemplate.definition.elements : previewTemplate.definition.backElements ?? []).map((el, index) => {
            const width = safeNumber(previewTemplate.widthMm, 85.6, 20, 200);
            const height = safeNumber(previewTemplate.heightMm, 53.98, 20, 200);
            const x = safeNumber(el.x, 0, 0, width);
            const y = safeNumber(el.y, 0, 0, height);
            const w = safeNumber(el.w, 10, 0, width);
            const h = safeNumber(el.h, 10, 0, height);
            const fontFamily = ['Arial, sans-serif', 'Georgia, serif', 'sans-serif', 'serif'].includes(el.fontFamily ?? '') ? el.fontFamily : 'Arial, sans-serif';
            const style: React.CSSProperties = {
              position: 'absolute',
              left: `${x / width * 100}%`,
              top: `${y / height * 100}%`,
              width: `${w / width * 100}%`,
              height: `${h / height * 100}%`,
              color: safeColor(el.color, '#211831'),
              background: safeColor(el.background, 'transparent'),
              fontSize: safeNumber(el.fontSize, 10, 5, 60),
              fontWeight: safeNumber(el.fontWeight, 500, 100, 900),
              fontFamily,
              textAlign: el.textAlign ?? 'left',
              border: `${safeNumber(el.borderWidth, 0, 0, 12)}px solid ${safeColor(el.color, '#512DA8')}`,
              opacity: safeNumber(el.opacity, 1, 0, 1),
              transform: `rotate(${safeNumber(el.rotation, 0, -360, 360)}deg)`,
              overflow: 'hidden',
              whiteSpace: 'pre-line',
            };
            if (el.kind === 'qr') return <img key={index} src={qrImage} alt={t('ui.n.idCardsSecureQr')} style={{ ...style, objectFit: 'contain' }} />;
            if (el.kind === 'photo' && !el.assetUrl) return <div key={index} style={{ ...style, display: 'grid', placeItems: 'center' }}>{card.photoUrl ? <ArtworkImage src={card.photoUrl} alt={t('ui.n.studentPhoto')} unavailableLabel={t('ui.n.studentPhoto')} fit="cover" variant="photo" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} /> : <span>{t('ui.n.studentPhoto')}</span>}</div>;
            if ((el.kind === 'image' || el.kind === 'logo' || el.kind === 'photo') && el.assetUrl) return <ArtworkImage key={index} src={el.assetUrl} alt={el.text || 'Card artwork'} unavailableLabel={t('ui.n.idCardsArtworkMissingLabel')} fit={el.objectFit ?? 'contain'} onUnavailable={onArtworkUnavailable} style={style} />;
            if (el.kind === 'logo') return <div key={index} style={style}>{el.text || 'SIPSARA KNOWLEDGE HUB'}</div>;
            const text = fieldText(el, card, l, previewTemplate.definition);
            return <div key={index} style={style}>{text}</div>;
          }) : side === 'front' ? <>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 'clamp(8px, 2.5vw, 11px)', fontWeight: 700, color: '#6a20bd', marginBottom: 6 }}>SIPSARA KNOWLEDGE HUB</div>
            <div style={{ fontSize: 'clamp(13px, 4vw, 18px)', fontWeight: 700, overflowWrap: 'anywhere' }}>{l === 'si' ? card.fullNameSi || card.fullNameEn : card.fullNameEn}</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>{card.studentNo || '—'}</div>
            <div className="muted" style={{ fontSize: 10, marginTop: 6 }}>
              {l === 'si' ? card.grade?.nameSi || card.grade?.nameEn || '' : card.grade?.nameEn || ''}<br />
              {l === 'si' ? card.branch?.nameSi || card.branch?.name || '' : card.branch?.name || ''}
            </div>
          </div>
          <div style={{ width: '22%', aspectRatio: '3 / 4', minWidth: 42, border: '1px solid #d8c5f4', borderRadius: 6, background: '#f5f0ff', display: 'grid', placeItems: 'center', overflow: 'hidden', order: -1 }}>
            {card.photoUrl ? <ArtworkImage src={card.photoUrl} alt={t('ui.n.studentPhoto')} unavailableLabel={t('ui.n.studentPhoto')} fit="cover" variant="photo" style={{ width: '100%', height: '100%' }} /> : <span className="muted" style={{ fontSize: 9, textAlign: 'center' }}>{t('ui.n.studentPhoto')}</span>}
          </div>
          <img src={qrImage} alt={t('ui.n.idCardsSecureQr')} style={{ width: '32%', maxWidth: 100, height: 'auto', marginLeft: 'auto', flex: 'none' }} />
          </> : <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center', background: '#fbf9ff' }}><div><strong style={{ color: '#6a20bd' }}>SIPSARA KNOWLEDGE HUB</strong><div className="muted" style={{ marginTop: 12, fontSize: 12 }}>If found, please return this card to the institute.</div><div className="muted" style={{ marginTop: 8, fontSize: 11 }}>{card.branch?.name || ''}</div></div></div>}
        </div></div>
  );
}

/** Saves both sides of every chosen card (or of every active student) in one ZIP file. */
function DownloadCards({ ids, onClose, canUseTemplate }: { ids: string[]; onClose: () => void; canUseTemplate: boolean }) {
  const t = useT(); const toast = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null); const [err, setErr] = useState<string | null>(null);
  const [face, setFace] = useState<{ card: any; qr: string; template: CardTemplate | null; side: 'front' | 'back' } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const faceRef = useRef<HTMLDivElement>(null); const open = useRef(true); const artworkMissing = useRef(false);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /** Only a missing file (404) means the photo itself is the problem; other failures are retried, then stop the run. */
  async function loadPhoto(url: string): Promise<string | undefined> {
    for (let attempt = 0; ; attempt++) {
      try { return await fetchPrivateDataUrl(url); } catch (e) {
        const status = (e as { status?: number })?.status;
        if (status === 404) return undefined;
        if (attempt === 2) throw e;
        await pause(status === 429 ? 20_000 : 1_500);
      }
    }
  }
  async function go() {
    setErr(null); setNotes([]); artworkMissing.current = false; setProgress({ done: 0, total: 0 });
    try {
      const chosen = [...ids];
      if (!chosen.length) for (let page = 1; ; page++) {
        const r = await api<Student[]>(`/students?status=ACTIVE&sort=studentNo&pageSize=100&page=${page}`);
        chosen.push(...r.data.map((s) => s.id));
        if (!r.data.length || chosen.length >= ((r.meta as any)?.total ?? 0)) break;
      }
      const rows: any[] = [];
      for (let i = 0; i < chosen.length; i += 200) rows.push(...(await api<any[]>('/admin/id-cards', { method: 'POST', body: { studentIds: chosen.slice(i, i + 200) } })).data);
      if (!rows.length) { setErr(t('ui.n.idCardsNone')); setProgress(null); return; }
      const templates = canUseTemplate ? (await api<CardTemplate[]>('/admin/documents/templates?documentType=STUDENT_ID&pageSize=100')).data : [];
      // Load the shared artwork once instead of once per card.
      const art = await resolvePrivateImageMap(rows.flatMap((s) => { const d = chooseCardTemplate(templates, s.branch?.id)?.definition; return [...(d?.elements ?? []), ...(d?.backElements ?? [])].map((e) => e.assetUrl); }));
      const local = (e: CardElement) => (e.assetUrl && art.has(e.assetUrl) ? { ...e, assetUrl: art.get(e.assetUrl) } : e);
      const QRCode = (await import('qrcode')).default;
      const files: { name: string; blob: Blob }[] = [];
      const failed: string[] = [];
      setProgress({ done: 0, total: rows.length });
      for (const [n, row] of rows.entries()) {
        const chosenTemplate = chooseCardTemplate(templates, row.branch?.id);
        const template = chosenTemplate && { ...chosenTemplate, definition: { ...chosenTemplate.definition, elements: chosenTemplate.definition.elements.map(local), backElements: chosenTemplate.definition.backElements?.map(local) } };
        const qr = await QRCode.toDataURL(row.qr, { width: 800, margin: 1, color: { dark: '#310D70', light: '#FFFFFF' } });
        let card = row;
        if (row.photoUrl) {
          const photo = await loadPhoto(row.photoUrl);
          // Never save a card without its photo: leave that student out and name them at the end.
          const test = new Image(); test.src = photo ?? '';
          if (!photo || !(await test.decode().then(() => true, () => false))) { failed.push(`${row.studentNo ?? ''} ${row.fullNameEn}`.trim()); setProgress({ done: n + 1, total: rows.length }); continue; }
          card = { ...row, photoUrl: photo };
        }
        for (const side of ['front', 'back'] as const) {
          if (side === 'back' && template && !template.definition.backElements?.length) continue;
          if (!open.current) return;
          flushSync(() => setFace({ card, qr, template, side }));
          // Artwork placeholders are aria-hidden until their image is ready.
          for (let i = 0; i < 200 && faceRef.current?.querySelector('[aria-hidden]'); i++) await pause(50);
          if (!open.current || !faceRef.current) return;
          if (faceRef.current.querySelector('[aria-hidden]')) throw new Error('IMAGE_TIMEOUT');
          await Promise.all(Array.from(faceRef.current.querySelectorAll('img')).map((i) => i.decode()));
          const blob = await cardToPng(faceRef.current, safeNumber(template?.widthMm, 85.6, 20, 200), safeNumber(template?.heightMm, 53.98, 20, 200));
          files.push({ name: `${(row.studentNo || row.id).replace(/[^\w.-]+/g, '-')}-${side}.png`, blob });
        }
        setProgress({ done: n + 1, total: rows.length });
      }
      if (!open.current) return;
      const zip = files.length ? await zipBlobs(files) : null;
      if (!open.current) return;
      if (zip) saveBlob(zip, `sipsara-id-cards-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })}.zip`);
      const done = rows.length - failed.length, skipped = chosen.length - rows.length;
      const issues = [...(failed.length ? [t('ui.n.idCardsZipNoPhoto', { names: failed.join(', ') })] : []), ...(skipped > 0 ? [t('ui.n.idCardsZipSkipped', { n: skipped })] : []), ...(artworkMissing.current ? [t('ui.n.idCardsArtworkUnavailable')] : [])];
      if (done) toast(true, t('ui.n.idCardsZipDone', { n: done }));
      if (!issues.length) { onClose(); return; }
      setNotes(issues);
    } catch (e) {
      if (!open.current) return;
      setErr(e instanceof Error && 'status' in e ? errorMessage(e, t) : t('ui.n.idCardsZipFailed'));
    }
    setFace(null); setProgress(null);
  }
  return <Dialog open onClose={onClose} title={t('ui.n.idCardsZip')} footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button type="button" className="btn btn-primary" onClick={() => void go()} disabled={!!progress}><FileArchive size={15} aria-hidden />{t('ui.n.idCardsZipStart')}</button></>}>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}
    {notes.map((n) => <div key={n} className="alert alert-warn" role="status">{n}</div>)}
    <p>{ids.length ? t('ui.n.idCardsZipSome', { n: ids.length }) : t('ui.n.idCardsZipAll')}</p>
    {progress && <p role="status">{progress.total ? t('ui.n.idCardsZipProgress', { done: progress.done, total: progress.total }) : t('ui.n.idCardsLoading')}</p>}
    {face && <div aria-hidden style={{ position: 'fixed', left: -5000, top: 0, pointerEvents: 'none' }}><CardFace key={`${face.card.id}-${face.side}`} card={face.card} qrImage={face.qr} template={face.template} side={face.side} faceRef={faceRef} onArtworkUnavailable={() => { artworkMissing.current = true; }} /></div>}
  </Dialog>;
}

function CardPreview({ student, onClose, onEdit, canEdit, canUseTemplate }: { student: Student; onClose: () => void; onEdit: (studentId: string) => void; canEdit: boolean; canUseTemplate: boolean }) {
  const t = useT();
  const l = useLocale();
  const [card, setCard] = useState<any>(null);
  const [qrImage, setQrImage] = useState('');
  const [template, setTemplate] = useState<CardTemplate | null>(null);
  const [templateArtworkUnavailable, setTemplateArtworkUnavailable] = useState(false);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        let result: { data: any };
        try {
          result = await api<any>(`/admin/id-cards/${student.id}/preview`, { method: 'POST' });
        } catch (error) {
          // Compatibility with an already-running pre-Document-Studio API: the bulk
          // endpoint has the same branch and permission checks and returns one card.
          if (!(error instanceof Error) || !('status' in error) || (error as { status?: number }).status !== 404) throw error;
          const bulk = await api<any[]>('/admin/id-cards', { method: 'POST', body: { studentIds: [student.id] } });
          const row = bulk.data?.[0];
          if (!row) throw error;
          result = { data: row };
        }
        const row = result.data;
        const QRCode = (await import('qrcode')).default;
        const image = await QRCode.toDataURL(row.qr, {
          width: 240,
          margin: 1,
          color: { dark: '#310D70', light: '#FFFFFF' },
        });
        if (active) {
          setCard(row);
          setQrImage(image);
        }
        if (canUseTemplate) {
          try {
            const templates = await api<CardTemplate[]>('/admin/documents/templates?documentType=STUDENT_ID&pageSize=100');
            const selected = chooseCardTemplate(templates.data, row.branch?.id);
            if (active && selected) {
              setTemplate(selected);
              setTemplateArtworkUnavailable(false);
            }
          } catch (error) {
            // Older running APIs can render the built-in card but predate Document
            // Studio templates. Keep the verified preview usable in that case.
            if (active && (!(error instanceof Error) || !('status' in error) || (error as { status?: number }).status !== 404)) setErr(errorMessage(error, t));
          }
        }
      } catch (error) {
        if (active) setErr(errorMessage(error, t));
      } finally {
        if (active) setBusy(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [student.id, t, canUseTemplate]);

  async function print() {
    if (!card || !qrImage) return;
    const w = window.open('', '_blank');
    if (!w) {
      setErr(t('ui.n.idCardsPopupBlocked'));
      return;
    }
    const activeElements = template ? (side === 'front' ? template.definition.elements : template.definition.backElements ?? []) : [];
    const resolvedImages = await resolvePrivateImageMap([
      card.photoUrl,
      ...activeElements.map((el) => el.assetUrl),
    ]);
    const width = safeNumber(template?.widthMm, 85.6, 20, 200);
    const height = safeNumber(template?.heightMm, 53.98, 20, 200);
    const fallbackPhotoSrc = card.photoUrl ? resolvedImages.get(card.photoUrl) : undefined;
    const markup = template
      ? printTemplateElements({ ...card, qrImage }, template, l, t('ui.n.idCardsArtworkMissingLabel'), side, resolvedImages)
      : side === 'front'
        ? `<article class="card"><div class="fallback-photo">${fallbackPhotoSrc ? `<img src="${esc(fallbackPhotoSrc)}" alt="">` : '<span>Photo</span>'}</div><div><div class="brand">SIPSARA KNOWLEDGE HUB</div><div class="name">${esc(l === 'si' ? card.fullNameSi || card.fullNameEn : card.fullNameEn)}</div><div class="no">${esc(card.studentNo || '')}</div><div class="meta">${esc(l === 'si' ? card.grade?.nameSi || card.grade?.nameEn || '' : card.grade?.nameEn || '')}<br>${esc(l === 'si' ? card.branch?.nameSi || card.branch?.name || '' : card.branch?.name || '')}</div></div><img class="qr" src="${qrImage}" alt="Secure student QR"></article>`
        : `<article class="card fallback-back"><div class="brand">SIPSARA KNOWLEDGE HUB</div><div class="back-note">If found, please return this card to the institute.</div><div class="back-branch">${esc(card.branch?.name || '')}</div></article>`;
    w.document.write(`<!doctype html><html><head><title>${esc(t('ui.n.idCardsPreview'))}</title><style>@page{size:${width}mm ${height}mm;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#24104f}.card{width:${width}mm;height:${height}mm;border:1px solid #d8c5f4;border-radius:4mm;padding:4mm;display:flex;align-items:center;gap:4mm;overflow:hidden}.fallback-photo{width:17mm;height:25mm;border:1px solid #d8c5f4;background:#f5f0ff;display:grid;place-items:center;font-size:8px;color:#6a20bd;overflow:hidden;flex:none}.fallback-photo img{width:100%;height:100%;object-fit:cover}.fallback-back{display:grid;place-items:center;text-align:center;background:#fbf9ff}.back-note{font-size:11pt;color:#5c536a}.back-branch{font-size:9pt;color:#6a20bd}.template-card{position:relative;padding:0;border-radius:0}.element{line-height:${l === 'si' ? 1.75 : 1.6};overflow-wrap:anywhere;position:absolute;overflow:hidden}.artwork-unavailable{place-items:center;padding:2mm;text-align:center;color:#6b4b00;background:#fff8e6;border:1px dashed #D4AF37;font-size:8pt}.brand{font-size:9pt;font-weight:700;color:#6a20bd;margin-bottom:2mm}.name{font-size:13pt;font-weight:700}.no{font-size:9pt;margin-top:1mm}.meta{font-size:8pt;margin-top:2mm;color:#5c536a}.qr{width:25mm;height:25mm;margin-left:auto}</style></head><body>${markup}<script>window.onload=()=>Promise.all(Array.from(document.images).map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r;}))).then(()=>window.print())</script></body></html>`);
    w.document.close();
  }

  async function downloadPng() {
    if (!card || !qrImage || !cardRef.current || saving) return;
    setSaving(true); setErr(null);
    try {
      const QRCode = (await import('qrcode')).default;
      // A larger QR than on screen, so it stays sharp and scannable in the saved picture.
      const qr = await QRCode.toDataURL(card.qr, { width: 800, margin: 1, color: { dark: '#310D70', light: '#FFFFFF' } });
      const blob = await cardToPng(cardRef.current, safeNumber(template?.widthMm, 85.6, 20, 200), safeNumber(template?.heightMm, 53.98, 20, 200), { from: qrImage, to: qr });
      saveBlob(blob, `${(card.studentNo || student.studentNo || 'student-id').replace(/[^\w.-]+/g, '-')}-${side}.png`);
    } catch {
      setErr(t('ui.n.idCardsPngFailed'));
    } finally { setSaving(false); }
  }

  const previewTemplate = template;

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={`${t('ui.n.idCardsPreview')} · ${student.studentNo ?? ''}`}
      footer={<>
        <button type="button" className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button>
        {canEdit && <button type="button" className="btn btn-ghost" onClick={() => onEdit(student.id)}><Pencil size={15} aria-hidden />{t('ui.n.idCardsEditTemplate')}</button>}
        <button type="button" className="btn btn-ghost" onClick={() => void downloadPng()} disabled={busy || saving || !card}><Download size={15} aria-hidden />{t('ui.n.idCardsPng')}</button>
        <button type="button" className="btn btn-primary" onClick={() => void print()} disabled={busy || !card}><Printer size={15} aria-hidden />{t('ui.n.idCardsPrint')}</button>
      </>}
    >
      {busy && <p>{t('ui.n.idCardsLoading')}</p>}
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {templateArtworkUnavailable && <div className="alert alert-bad" role="status">{t('ui.n.idCardsArtworkUnavailable')}</div>}
      {card && qrImage && <div style={{ display: 'grid', justifyItems: 'center', gap: '1rem' }}>
        <div className="row" role="group" aria-label="ID card side">
          <button type="button" className={`btn btn-sm ${side === 'front' ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={side === 'front'} onClick={() => setSide('front')}>{t('ui.n.idCardsFront')}</button>
          <button type="button" className={`btn btn-sm ${side === 'back' ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={side === 'back'} disabled={Boolean(previewTemplate && !previewTemplate.definition.backElements?.length)} onClick={() => setSide('back')}>{t('ui.n.idCardsBack')}</button>
        </div>
        <CardFace card={card} qrImage={qrImage} template={previewTemplate} side={side} faceRef={cardRef} onArtworkUnavailable={() => setTemplateArtworkUnavailable(true)} />
        <p className="muted" style={{ margin: 0, textAlign: 'center', fontSize: 13 }}>{t('ui.n.idCardsPreviewHint')}</p>
      </div>}
    </Dialog>
  );
}

function PrintCards({ ids, onClose, canUseTemplate }: { ids: string[]; onClose: () => void; canUseTemplate: boolean }) {
  const t = useT(); const l = useLocale(); const toast = useToast(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function print() {
    setBusy(true); setErr(null);
    const w = window.open('', '_blank');
    if (!w) { setErr(t('ui.n.idCardsPopupBlocked')); setBusy(false); return; }
    try {
      const r = await api<any[]>('/admin/id-cards', { method: 'POST', body: { studentIds: ids } });
      const QRCode = (await import('qrcode')).default;
      const cards = await Promise.all(r.data.map(async (s: any) => ({
        ...s,
        photoUrl: s.photoUrl ?? (s.hasPhoto === false ? null : `/api/v1/admin/id-cards/${encodeURIComponent(s.id)}/photo`),
        qrImage: await QRCode.toDataURL(s.qr, { width: 150, margin: 1, color: { dark: '#310D70', light: '#FFFFFF' } }),
      })));
      let templates: CardTemplate[] = [];
      if (canUseTemplate) {
        const result = await api<CardTemplate[]>('/admin/documents/templates?documentType=STUDENT_ID&pageSize=100');
        templates = result.data;
      }
      const assetUrls = cards.flatMap((s: any) => {
        const tpl = chooseCardTemplate(templates, s.branch?.id);
        return [...(tpl?.definition.elements ?? []), ...(tpl?.definition.backElements ?? [])].map((el) => el.assetUrl);
      });
      const resolvedImages = await resolvePrivateImageMap([
        ...cards.map((s: any) => s.photoUrl),
        ...assetUrls,
      ]);
      const title = esc(t('ui.n.idCards'));
      const missingLabel = t('ui.n.idCardsArtworkMissingLabel');
      const frontMarkup = cards.map((s: any) => {
        const cardTemplate = chooseCardTemplate(templates, s.branch?.id);
        const photoSrc = s.photoUrl ? resolvedImages.get(s.photoUrl) : undefined;
        return cardTemplate
          ? printTemplateElements(s, cardTemplate, l, missingLabel, 'front', resolvedImages)
          : `<article class="card"><div class="fallback-photo">${photoSrc ? `<img src="${esc(photoSrc)}" alt="">` : '<span>Photo</span>'}</div><div><div class="brand">SIPSARA KNOWLEDGE HUB</div><div class="name">${esc(l === 'si' ? s.fullNameSi || s.fullNameEn : s.fullNameEn)}</div><div class="no">${esc(s.studentNo || '')}</div><div class="meta">${esc(l === 'si' ? s.grade?.nameSi || s.grade?.nameEn || '' : s.grade?.nameEn || '')}<br>${esc(l === 'si' ? s.branch?.nameSi || s.branch?.name || '' : s.branch?.name || '')}</div></div><img class="qr" src="${s.qrImage}" alt="QR"></article>`;
      }).join('');
      const hasBack = cards.some((s: any) => {
        const selected = chooseCardTemplate(templates, s.branch?.id);
        return selected?.definition.backElements?.length;
      });
      const backMarkup = hasBack
        ? cards.map((s: any) => {
          const cardTemplate = chooseCardTemplate(templates, s.branch?.id);
          return cardTemplate?.definition.backElements?.length
            ? printTemplateElements(s, cardTemplate, l, missingLabel, 'back', resolvedImages)
            : '<article class="card blank-card"></article>';
        }).join('')
        : '';
      w.document.write(`<!doctype html><html><head><title>${title}</title><style>*{box-sizing:border-box}body{font-family:Arial,sans-serif;margin:12mm;color:#24104f}.grid{display:grid;grid-template-columns:repeat(2,86mm);gap:8mm;align-items:start}.back-grid{page-break-before:always;break-before:page}.card{width:85.6mm;height:53.98mm;border:1px solid #d8c5f4;border-radius:5mm;padding:5mm;display:flex;align-items:center;gap:5mm;break-inside:avoid}.fallback-photo{width:17mm;height:25mm;border:1px solid #d8c5f4;background:#f5f0ff;display:grid;place-items:center;font-size:8px;color:#6a20bd;overflow:hidden;flex:none}.fallback-photo img{width:100%;height:100%;object-fit:cover}.template-card{position:relative;padding:0;border-radius:0;overflow:hidden}.element{line-height:${l === 'si' ? 1.75 : 1.6};overflow-wrap:anywhere;position:absolute;overflow:hidden}.artwork-unavailable{place-items:center;padding:2mm;text-align:center;color:#6b4b00;background:#fff8e6;border:1px dashed #D4AF37;font-size:8pt}.brand{font-size:11px;font-weight:700;color:#6a20bd;margin-bottom:3mm}.name{font-size:17px;font-weight:700}.no{font-size:12px;margin-top:2mm;color:#5c536a}.meta{font-size:10px;margin-top:3mm;color:#5c536a}.qr{width:30mm;height:30mm;margin-left:auto}@media print{body{margin:0}.grid{gap:5mm}}</style></head><body><section class="grid">${frontMarkup}</section>${backMarkup ? `<section class="grid back-grid">${backMarkup}</section>` : ''}<script>window.onload=()=>Promise.all(Array.from(document.images).map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r;}))).then(()=>window.print())</script></body></html>`);
      w.document.close(); toast(true, t('ui.idCardsPrinted', { n: cards.length })); onClose();
    } catch (e) { w.close(); setErr(errorMessage(e, t)); setBusy(false); }
  }
  return <Dialog open onClose={onClose} title={t('ui.idCardsPrintTitle')} footer={<><button className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button className="btn btn-primary" onClick={print} disabled={busy}><Printer size={15} aria-hidden />{t('ui.idCardsPrint')}</button></>}>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}<p>{t('ui.idCardsPrintHint', { n: ids.length })}</p>
  </Dialog>;
}

function Reissue({ student, onClose, onDone }: { student: Student; onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  async function go() { setBusy(true); try { await api(`/admin/id-cards/${student.id}/reissue`, { method: 'POST' }); toast(true, t('ui.idCardsReissued')); onDone(); } catch (e) { setErr(errorMessage(e, t)); setBusy(false); } }
  return <Dialog open onClose={onClose} title={t('ui.idCardsReissue')} footer={<><button className="btn btn-ghost" onClick={onClose}>{t('actions.cancel')}</button><button className="btn btn-danger" onClick={go} disabled={busy}><RotateCcw size={15} aria-hidden />{t('ui.idCardsReissue')}</button></>}>
    {err && <div className="alert alert-bad" role="alert">{err}</div>}<p>{t('ui.idCardsReissueHint', { name: student.fullNameEn, no: student.studentNo || '' })}</p>
  </Dialog>;
}

function Cards() {
  const t = useT(); const router = useRouter(); const me = useMe(); const canPreview = can(me, 'students.manage'); const canEditDesign = can(me, 'documents.template.edit') || can(me, 'documents.template.create'); const canUseTemplate = can(me, 'documents.view') || canEditDesign; const [selected, setSelected] = useState<string[]>([]); const [print, setPrint] = useState(false); const [zip, setZip] = useState(false); const [reissue, setReissue] = useState<Student | null>(null); const [preview, setPreview] = useState<Student | null>(null); const [reload, setReload] = useState(0);
  const openDesigner = (studentId?: string) => {
    const params = new URLSearchParams({ type: 'STUDENT_ID', returnTo: '/admin/id-cards' });
    if (studentId) params.set('studentId', studentId);
    router.push(`/admin/documents?${params.toString()}`);
  };
  const onSelectionChange = useCallback((rows: Student[]) => setSelected(rows.map((r) => r.id)), []);
  return <>
    <DataTable<Student> id="id-cards" path="/students" searchable selectable={canPreview} reloadKey={reload} onSelectionChange={onSelectionChange} bulkActions={canPreview ? (rows, clear) => <button className="btn btn-primary btn-sm" onClick={() => { setSelected(rows.map((r) => r.id)); setPrint(true); clear(); }}><Printer size={15} aria-hidden />{t('ui.idCardsPrint')}</button> : undefined} toolbar={<div className="row">
      {canPreview && <button type="button" className="btn btn-primary btn-sm" onClick={() => setZip(true)}><FileArchive size={15} aria-hidden />{selected.length ? t('ui.n.idCardsZipSelected', { n: selected.length }) : t('ui.n.idCardsZip')}</button>}
      {canEditDesign && <button className="btn btn-ghost btn-sm" onClick={() => openDesigner()}><Pencil size={15} aria-hidden />{t('ui.n.idCardsEditTemplate')}</button>}
      {selected.length > 0 && <button className="btn btn-primary btn-sm" onClick={() => setPrint(true)}><CreditCard size={15} aria-hidden />{t('ui.idCardsPrint')}</button>}
    </div>} columns={[{ key: 'studentNo', header: t('fin.studentNo'), sortable: true, cell: (s) => canPreview ? <button type="button" onClick={() => setPreview(s)} title={t('ui.n.idCardsPreview')} style={{ border: 0, background: 'transparent', padding: 0, color: 'var(--purple)', font: 'inherit', cursor: 'pointer' }}><b>{s.studentNo || '—'}</b></button> : <b>{s.studentNo || '—'}</b> }, { key: 'name', header: t('dt.name'), sortable: true, cell: (s) => canPreview ? <button type="button" onClick={() => setPreview(s)} style={{ border: 0, background: 'transparent', padding: 0, color: 'inherit', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}>{s.fullNameEn}{s.fullNameSi && <span className="muted"> · {s.fullNameSi}</span>}</button> : <span>{s.fullNameEn}{s.fullNameSi && <span className="muted"> · {s.fullNameSi}</span>}</span> }, { key: 'grade', header: t('ui.n.grades'), cell: (s) => s.grade?.nameEn || '—' }, { key: 'branch', header: t('ui.n.branches'), cell: (s) => s.branch?.name || '—' }, { key: '_a', header: t('dt.actions'), align: 'end', csv: () => '', cell: (s) => <span className="row" style={{ justifyContent: 'flex-end', gap: '.25rem' }}>{canPreview && <button type="button" className="icon-btn" onClick={() => setPreview(s)} aria-label={`${t('ui.n.idCardsPreview')} ${s.studentNo}`} title={t('ui.n.idCardsPreview')}><Eye size={15} /></button>}{canPreview && <button type="button" className="icon-btn" onClick={() => setReissue(s)} aria-label={`${t('ui.idCardsReissue')} ${s.studentNo}`} title={t('ui.idCardsReissue')}><RotateCcw size={15} /></button>}</span> }]} />
    {print && <PrintCards ids={selected} onClose={() => setPrint(false)} canUseTemplate={canUseTemplate} />}
    {zip && <DownloadCards ids={selected} onClose={() => setZip(false)} canUseTemplate={canUseTemplate} />}
    {preview && <CardPreview student={preview} onClose={() => setPreview(null)} onEdit={(studentId) => {
      const params = new URLSearchParams({ type: 'STUDENT_ID', studentId, returnTo: '/admin/id-cards' });
      router.push(`/admin/documents?${params.toString()}`);
    }} canEdit={canEditDesign} canUseTemplate={canUseTemplate} />}
    {reissue && <Reissue student={reissue} onClose={() => setReissue(null)} onDone={() => { setReissue(null); setReload((x) => x + 1); }} />}
  </>;
}

export default function Page() { const t = useT(); return <PortalShell title={t('ui.n.idCards')} help="idcards.designer" subtitle={t('ui.idCardsHint')}><Cards /></PortalShell>; }
