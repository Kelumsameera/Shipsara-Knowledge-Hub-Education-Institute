/**
 * Saves the card shown in the preview as a PNG, so the picture looks exactly like the preview.
 * The preview's images are already data: URLs (see ArtworkImage); nothing is uploaded anywhere.
 */
export async function cardToPng(card: HTMLElement, widthMm: number, heightMm: number, replaceImage?: { from: string; to: string }, scale = 6): Promise<Blob> {
  const w = (widthMm * 96) / 25.4, h = (heightMm * 96) / 25.4;
  const clone = card.cloneNode(true) as HTMLElement;
  // Site styles do not reach the picture, so carry over what the card takes from them.
  const from = [card, ...card.querySelectorAll<HTMLElement>('*')], to = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  from.forEach((el, i) => {
    const c = getComputedStyle(el), s = to[i]!.style;
    s.color = c.color; s.fontFamily = c.fontFamily; s.fontSize = c.fontSize; s.fontWeight = c.fontWeight;
    const ratio = parseFloat(c.lineHeight) / parseFloat(c.fontSize);
    if (Number.isFinite(ratio)) s.lineHeight = String(ratio);
    s.boxSizing = 'border-box'; s.overflowWrap = 'anywhere';
  });
  clone.style.boxShadow = 'none'; clone.style.width = `${w}px`; clone.style.height = `${h}px`; clone.style.aspectRatio = 'auto';
  if (replaceImage) clone.querySelectorAll('img').forEach((img) => { if (img.getAttribute('src') === replaceImage.from) img.setAttribute('src', replaceImage.to); });
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${w} ${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
  ctx.drawImage(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG_FAILED'))), 'image/png'));
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
