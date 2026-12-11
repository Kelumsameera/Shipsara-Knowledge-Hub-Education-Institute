// Safe Markdown renderer for Help Center articles, manuals and PDFs.
// Security model: the WHOLE input is HTML-escaped first; only the tags produced below can appear in the output.
// Raw HTML, inline event handlers and script/data/javascript URLs are therefore impossible.

export interface MarkdownOptions {
  /** Prefix for heading ids (avoids clashes when several documents share a page). */
  idPrefix?: string;
  /** Rewrite a relative image path (e.g. screenshots) to a served URL. */
  imageBase?: string;
}
export interface MarkdownHeading { level: number; id: string; text: string }

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** Only http(s), mailto, tel, site-relative and in-page links are allowed. Protocol-relative URLs are refused. */
export function safeUrl(raw: string): string | null {
  const u = raw.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(u)) return u;
  if (u.startsWith('#')) return u;
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\')) return u;
  if (/^[a-z0-9][a-z0-9._/-]*$/i.test(u) && !u.includes('..') && !u.includes(':')) return u; // plain relative path
  return null;
}

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'section';
}

/** Inline formatting on ALREADY-ESCAPED text. */
function inline(escaped: string, o: MarkdownOptions): string {
  const codes: string[] = [];
  let s = escaped.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => {
    const url = safeUrl(src.replace(/&amp;/g, '&'));
    if (!url || /^(mailto|tel):/i.test(url)) return alt;
    const full = o.imageBase && !/^(https?:)?\//i.test(url) ? `${o.imageBase.replace(/\/$/, '')}/${url}` : url;
    return `<img src="${escapeHtml(full)}" alt="${alt}" loading="lazy">`;
  });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
    const url = safeUrl(href.replace(/&amp;/g, '&'));
    if (!url) return text;
    const ext = /^https?:/i.test(url);
    return `<a href="${escapeHtml(url)}"${ext ? ' target="_blank" rel="noopener noreferrer nofollow"' : ''}>${text}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  s = s.replace(/(^|[\s(])_([^_\s][^_]*)_(?=[\s.,;:!?)]|$)/g, '$1<em>$2</em>');
  // eslint-disable-next-line no-control-regex -- NUL is the placeholder for extracted inline code
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

const isTableSep = (l: string) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);
const cells = (l: string) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function renderMarkdown(md: string, o: MarkdownOptions = {}): { html: string; headings: MarkdownHeading[] } {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  const headings: MarkdownHeading[] = [];
  const used = new Map<string, number>();
  let i = 0;
  const para: string[] = [];
  const flush = () => { if (para.length) { out.push(`<p>${inline(escapeHtml(para.join(' ')), o)}</p>`); para.length = 0; } };

  while (i < lines.length) {
    const line = lines[i]!;
    const fence = /^```\s*([\w-]*)\s*$/.exec(line);
    if (fence) {
      flush();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i]!)) body.push(lines[i++]!);
      i++;
      const lang = fence[1] ? ` class="lang-${escapeHtml(fence[1])}"` : '';
      out.push(`<pre${lang}><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      flush();
      const level = h[1]!.length;
      const text = h[2]!;
      let id = (o.idPrefix ?? '') + slugify(text);
      const n = used.get(id) ?? 0; used.set(id, n + 1); if (n) id += `-${n}`;
      headings.push({ level, id, text });
      out.push(`<h${level} id="${escapeHtml(id)}">${inline(escapeHtml(text), o)}</h${level}>`);
      i++; continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flush(); out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(line)) {
      flush();
      const body: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i]!)) body.push(lines[i++]!.replace(/^\s*>\s?/, ''));
      const kind = /^\*\*(Warning|Important|අවවාදයයි|වැදගත්)\b/i.test(body[0] ?? '') ? 'warn' : 'note';
      out.push(`<blockquote class="callout callout-${kind}">${renderMarkdown(body.join('\n'), { ...o, idPrefix: (o.idPrefix ?? '') + 'q-' }).html}</blockquote>`);
      continue;
    }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1]!)) {
      flush();
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i]!)) rows.push(cells(lines[i++]!));
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(escapeHtml(c), o)}</th>`).join('')}</tr></thead><tbody>${
        rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(escapeHtml(r[k] ?? ''), o)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const li = /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      flush();
      const ordered = /\d/.test(li[1]!);
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(lines[i]!);
        if (m && /\d/.test(m[1]!) === ordered) { items.push(m[2]!); i++; continue; }
        if (lines[i]!.trim() && /^\s{2,}\S/.test(lines[i]!) && items.length) { items[items.length - 1] += ' ' + lines[i]!.trim(); i++; continue; }
        break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(escapeHtml(t), o)}</li>`).join('')}</${tag}>`);
      continue;
    }
    if (!line.trim()) { flush(); i++; continue; }
    para.push(line.trim());
    i++;
  }
  flush();
  return { html: out.join('\n'), headings };
}

/** Plain text for search indexing and summaries. */
export function markdownToText(md: string): string {
  return md.replace(/```[\s\S]*?```/g, ' ').replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
