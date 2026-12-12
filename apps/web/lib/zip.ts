/** Minimal ZIP writer (no compression). PNG files are already compressed, so storing them is enough. */
const TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(d: Uint8Array) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = TABLE[(c ^ d[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export async function zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = [], central: BlobPart[] = [];
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0, centralSize = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), crc = crc32(new Uint8Array(await f.blob.arrayBuffer())), size = f.blob.size;
    // Fields shared by the local and central headers: version, UTF-8 flag, stored, time, date, crc, sizes, name length, no extra.
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x0800, true); v.setUint16(at + 4, 0, true); v.setUint16(at + 6, time, true); v.setUint16(at + 8, date, true);
      v.setUint32(at + 10, crc, true); v.setUint32(at + 14, size, true); v.setUint32(at + 18, size, true); v.setUint16(at + 22, name.length, true);
    };
    const local = new DataView(new ArrayBuffer(30)); local.setUint32(0, 0x04034b50, true); common(local, 4);
    const cd = new DataView(new ArrayBuffer(46)); cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); common(cd, 6); cd.setUint32(42, offset, true);
    parts.push(local.buffer as ArrayBuffer, name, f.blob); central.push(cd.buffer as ArrayBuffer, name);
    offset += 30 + name.length + size; centralSize += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer as ArrayBuffer], { type: 'application/zip' });
}
