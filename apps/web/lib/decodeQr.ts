/** Decode a QR from an image or video frame: native BarcodeDetector first, jsQR fallback (iPhone Safari, Firefox). */
export async function decodeFrame(
  src: CanvasImageSource & { width?: number; height?: number },
  w: number,
  h: number,
  canvas: HTMLCanvasElement,
  detector: any,
): Promise<string | undefined> {
  if (detector) {
    try {
      const c = (await detector.detect(src))[0]?.rawValue;
      if (c) return c;
    } catch {
      /* fall through */
    }
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !w || !h) return undefined;
  const scale = Math.min(1, 800 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  const jsQR = (await import('jsqr')).default;
  return (
    jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, {
      inversionAttempts: 'attemptBoth',
    })?.data || undefined
  );
}
