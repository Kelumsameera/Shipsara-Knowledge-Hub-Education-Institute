// Builds the bilingual user manuals from docs/help into docs/manuals/files/:
//   <manual>.<en|si>.md    Markdown (one file, all chapters)
//   <manual>.<en|si>.pdf   A4 PDF printed by headless Chrome/Edge (HarfBuzz shaping; Noto Sans Sinhala embedded)
//   <manual>.<en|si>.docx  Word document (system Sinhala fonts: Nirmala UI / Iskoola Pota)
// Which articles go into which manual is the `manuals:` front-matter of each article; audiences and download rights
// come from MANUALS in packages/config/src/help.ts. Restricted manuals are served only through the API's
// authorised download endpoint.
// Usage: node scripts/docs/build-manuals.mjs [--only=teacher] [--no-pdf] [--no-docx]
// Needs Chrome or Edge for PDF (CHROME_PATH overrides auto-detection).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { root, config, loadArticles, loadCategories, mediaDir } from './lib.mjs';
import { withBrowser } from './cdp.mjs';

const outDir = path.join(root, 'docs/manuals/files');
const fontDir = path.join(root, 'apps/web/app/fonts');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const only = arg('only');
const wantPdf = !process.argv.includes('--no-pdf');
const wantDocx = !process.argv.includes('--no-docx');

const INTRO = {
  en: (title) => `This manual is generated from the Help Center articles of Sipsara Knowledge Hub. It describes only features that exist in the system. The same articles are available, always up to date, under **Help** in the portal.\n\nThis edition: **${title}**. Screens and menus you see depend on your role and branch.`,
  si: (title) => `මෙම අත්පොත සකස් කර ඇත්තේ සිප්සාරා දැනුම් කේන්ද්‍රයේ උදව් මධ්‍යස්ථාන ලිපි වලිනි. එහි විස්තර කරන්නේ පද්ධතියේ ඇති විශේෂාංග පමණි. එම ලිපිම, සැමවිටම යාවත්කාලීනව, ද්වාරයේ **උදව්** යටතේ ලබා ගත හැක.\n\nමෙම සංස්කරණය: **${title}**. ඔබට පෙනෙන තිර සහ මෙනු ඔබේ භූමිකාව සහ ශාඛාව අනුව වෙනස් වේ.`,
};
const L = {
  en: { contents: 'Contents', intro: 'About this manual', generated: 'Generated', page: 'Page', of: 'of', audience: 'For' },
  si: { contents: 'පටුන', intro: 'මෙම අත්පොත ගැන', generated: 'සකස් කළේ', page: 'පිටුව', of: '/', audience: 'සඳහා' },
};

function edition() {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  return { date: new Date().toISOString().slice(0, 10), name: pkg.name };
}

/** Chapters for one manual and language, with in-manual links rewritten to anchors. */
function chapters(key, lang) {
  const cats = loadCategories();
  const order = new Map(cats.map((c) => [c.slug, c.order ?? 0]));
  const arts = loadArticles().filter((a) => a.manuals.includes(key))
    .sort((a, b) => (order.get(a.category) ?? 999) - (order.get(b.category) ?? 999) || a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
  const inManual = new Set(arts.map((a) => a.slug));
  return arts.map((a) => {
    let body = lang === 'si' ? a.bodySi : a.bodyEn;
    body = body.replace(/\]\(([a-z0-9-]+)\)/g, (m, slug) => (inManual.has(slug) ? `](#a-${slug})` : m.replace(`(${slug})`, `(/help/${slug})`)));
    // Each article starts with "# Title": demote so the article title is a chapter heading (h2) in the manual.
    body = body.replace(/^(#{1,3}) /gm, (_, h) => `${'#'.repeat(Math.min(h.length + 1, 4))} `);
    return { slug: a.slug, title: lang === 'si' ? a.titleSi : a.titleEn, body };
  });
}

// ── HTML / PDF ────────────────────────────────────────────────────────────
function html(manual, lang, chs, ed) {
  const title = lang === 'si' ? manual.titleSi : manual.titleEn;
  const font = (f, w) => `@font-face{font-family:"Noto Sans Sinhala";font-weight:${w};src:url("${pathToFileURL(path.join(fontDir, f)).href}") format("woff2");}`;
  const css = `${font('noto-sans-sinhala-sinhala-400-normal.woff2', 400)}${font('noto-sans-sinhala-sinhala-700-normal.woff2', 700)}
@font-face{font-family:"Inter";font-weight:100 900;src:url("${pathToFileURL(path.join(fontDir, 'inter-latin-wght-normal.woff2')).href}") format("woff2");}
@page{size:A4;margin:18mm 16mm 20mm}
body{font-family:"Inter","Noto Sans Sinhala",sans-serif;font-size:10.5pt;line-height:1.6;color:#211831}
:lang(si) body, body:lang(si){font-family:"Noto Sans Sinhala","Inter",sans-serif;line-height:1.75}
h1,h2,h3,h4{color:#310D70;line-height:1.3;break-after:avoid}
h2{font-size:17pt;border-bottom:2px solid #D4AF37;padding-bottom:4pt;margin-top:0}
h3{font-size:12.5pt;margin-top:14pt} h4{font-size:11pt}
.chapter{break-before:page}
.cover{height:240mm;display:flex;flex-direction:column;justify-content:center;border-left:8pt solid #512DA8;padding-left:14mm}
.cover .kicker{color:#512DA8;font-weight:700;letter-spacing:.04em} .cover h1{font-size:30pt;margin:6pt 0} .cover p{color:#5b5470}
.toc ol{padding-left:16pt} .toc li{margin:3pt 0} .toc a{color:#211831;text-decoration:none}
table{border-collapse:collapse;width:100%;font-size:9.5pt;margin:8pt 0;break-inside:auto} th,td{border:1px solid #d8cff0;padding:4pt 6pt;text-align:left;vertical-align:top} th{background:#F5F0FF}
tr{break-inside:avoid}
code{font-family:Consolas,monospace;background:#F5F0FF;padding:0 3pt;border-radius:3pt;font-size:9pt}
pre{background:#F5F0FF;padding:8pt;border-radius:4pt;white-space:pre-wrap;font-size:8.5pt}
.callout{border-left:4pt solid #512DA8;background:#F5F0FF;padding:5pt 9pt;margin:8pt 0;break-inside:avoid} .callout-warn{border-color:#b45309;background:#fff7ed} .callout p{margin:2pt 0}
img{max-width:100%;border:1px solid #d8cff0;border-radius:4pt} a{color:#512DA8}`;
  const R = config.renderMarkdown;
  const imageBase = pathToFileURL(mediaDir).href;
  const toc = chs.map((c) => `<li><a href="#a-${c.slug}">${config.escapeHtml(c.title)}</a></li>`).join('');
  const body = chs.map((c) => `<section class="chapter" id="a-${c.slug}">${R(c.body, { idPrefix: `${c.slug}-`, imageBase }).html.replaceAll('src="/help-media/', `src="${imageBase}/`)}</section>`).join('\n');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${config.escapeHtml(title)}</title><style>${css}</style></head><body>
<section class="cover"><p class="kicker">SIPSARA KNOWLEDGE HUB · සිප්සාරා දැනුම් කේන්ද්‍රය</p><h1>${config.escapeHtml(title)}</h1>
<p>${L[lang].generated}: ${ed.date}</p></section>
<section class="chapter toc"><h2>${L[lang].contents}</h2><ol><li><a href="#intro">${L[lang].intro}</a></li>${toc}</ol></section>
<section class="chapter" id="intro"><h2>${L[lang].intro}</h2>${R(INTRO[lang](title)).html}</section>
${body}</body></html>`;
}

async function printPdf(cdp, htmlFile, lang, title) {
  const loaded = cdp.event('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: pathToFileURL(htmlFile).href });
  await loaded;
  await cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true });
  const foot = `<div style="font-family:'Noto Sans Sinhala',Inter,sans-serif;font-size:7.5pt;color:#6b6480;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>${config.escapeHtml(title)}</span><span>${L[lang].page} <span class="pageNumber"></span> ${L[lang].of} <span class="totalPages"></span></span></div>`;
  const r = await cdp.send('Page.printToPDF', { paperWidth: 8.27, paperHeight: 11.69, printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: foot, generateDocumentOutline: true, generateTaggedPDF: true });
  return Buffer.from(r.data, 'base64');
}

// ── DOCX ──────────────────────────────────────────────────────────────────
const X = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function runs(text) {
  // **bold**, *italic*/_italic_, `code`, [link](url) → text runs (links become "text (url)" for external URLs).
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|(?:^|(?<=\s))[*_][^*_\s][^*_]*[*_](?=\s|[.,;:!?)]|$))/g;
  let last = 0; let m;
  const plain = (s) => s && out.push(`<w:r><w:t xml:space="preserve">${X(s)}</w:t></w:r>`);
  while ((m = re.exec(text))) {
    plain(text.slice(last, m.index)); last = m.index + m[0].length;
    const t = m[0];
    if (t.startsWith('**')) out.push(`<w:r><w:rPr><w:b/><w:bCs/></w:rPr><w:t xml:space="preserve">${X(t.slice(2, -2))}</w:t></w:r>`);
    else if (t.startsWith('`')) out.push(`<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:fill="F5F0FF"/></w:rPr><w:t xml:space="preserve">${X(t.slice(1, -1))}</w:t></w:r>`);
    else if (t.startsWith('[')) { const lm = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t); const ext = /^https?:/.test(lm[2]); out.push(`<w:r><w:rPr><w:color w:val="512DA8"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${X(lm[1])}${ext ? ` (${X(lm[2])})` : ''}</w:t></w:r>`); }
    else out.push(`<w:r><w:rPr><w:i/><w:iCs/></w:rPr><w:t xml:space="preserve">${X(t.slice(1, -1))}</w:t></w:r>`);
  }
  plain(text.slice(last));
  return out.join('');
}
const para = (text, { style, shade, indent } = {}) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${indent ? `<w:ind w:left="${indent}" w:hanging="300"/>` : ''}${shade ? `<w:shd w:val="clear" w:fill="${shade}"/><w:pBdr><w:left w:val="single" w:sz="24" w:space="6" w:color="512DA8"/></w:pBdr>` : ''}</w:pPr>${runs(text)}</w:p>`;
function pngSize(buf) { return buf.readUInt32BE(0) === 0x89504e47 ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null; }

function docx(manual, lang, chs, ed) {
  const media = []; const body = [];
  const title = lang === 'si' ? manual.titleSi : manual.titleEn;
  body.push(para('SIPSARA KNOWLEDGE HUB · සිප්සාරා දැනුම් කේන්ද්‍රය', { style: 'Subtitle' }), para(title, { style: 'Title' }), para(`${L[lang].generated}: ${ed.date}`));
  body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>', para(L[lang].contents, { style: 'Heading1' }));
  chs.forEach((c, i) => body.push(para(`${i + 1}. ${c.title}`)));
  const blocks = [{ title: L[lang].intro, body: INTRO[lang](title) }, ...chs.map((c) => ({ title: null, body: c.body }))];
  for (const b of blocks) {
    body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    if (b.title) body.push(para(b.title, { style: 'Heading1' }));
    const lines = b.body.split('\n'); let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) { i++; while (i < lines.length && !/^```/.test(lines[i])) body.push(`<w:p><w:pPr><w:shd w:val="clear" w:fill="F5F0FF"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${X(lines[i++])}</w:t></w:r></w:p>`); i++; continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(line);
      if (h) { body.push(para(h[2], { style: `Heading${Math.min(h[1].length - 1 || 1, 3)}` })); i++; continue; }
      if (/^\s*>/.test(line)) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); body.push(para(q.join(' '), { shade: 'F5F0FF' })); continue; }
      if (/^\s*\|/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) {
        const cellsOf = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
        const head = cellsOf(line); i += 2; const rows = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(cellsOf(lines[i++]));
        const w = Math.floor(9000 / head.length);
        const tc = (t, hd) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${hd ? '<w:shd w:val="clear" w:fill="F5F0FF"/>' : ''}</w:tcPr>${para(hd ? `**${t}**` : t)}</w:tc>`;
        body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((s) => `<w:${s} w:val="single" w:sz="4" w:color="D8CFF0"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${head.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr>${head.map((c) => tc(c, true)).join('')}</w:tr>${rows.map((r) => `<w:tr>${head.map((_, k) => tc(r[k] ?? '', false)).join('')}</w:tr>`).join('')}</w:tbl>`, '<w:p/>');
        continue;
      }
      const img = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/.exec(line);
      if (img) {
        const file = path.join(mediaDir, img[2].replace(/^\/?help-media\//, ''));
        const buf = existsSync(file) ? readFileSync(file) : null; const sz = buf && pngSize(buf);
        if (buf && sz) {
          const n = media.length + 1; media.push(buf);
          const cx = Math.round(Math.min(6, sz.w / 96) * 914400); const cy = Math.round(cx * sz.h / sz.w);
          body.push(`<w:p><w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Figure ${n}" descr="${X(img[1])}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`, para(`*${img[1]}*`));
        } else body.push(para(`*${img[1]}*`));
        i++; continue;
      }
      const li = /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(line);
      if (li) { body.push(para(`${/\d/.test(li[1]) ? li[1] : '•'}\t${li[2]}`, { indent: 600 })); i++; continue; }
      if (line.trim() && !/^\s*(---|\*\*\*)\s*$/.test(line)) { const p = [line.trim()]; i++; while (i < lines.length && lines[i].trim() && !/^(#|>|\||```|\s*([-*]|\d+[.)])\s)/.test(lines[i])) p.push(lines[i++].trim()); body.push(para(p.join(' '))); continue; }
      i++;
    }
  }
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:t xml:space="preserve">${X(title)} · ${L[lang].page} </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1077" w:bottom="1134" w:left="1077" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const rf = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Nirmala UI" w:eastAsia="Calibri"/>';
  const hs = (id, name, size) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${Number(id.slice(-1)) - 1 || 0}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="310D70"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${rf}<w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="${lang === 'si' ? 'si-LK' : 'en-GB'}" w:bidi="si-LK"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${hs('Heading1', 'heading 1', 32)}${hs('Heading2', 'heading 2', 26)}${hs('Heading3', 'heading 3', 23)}
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:bCs/><w:color w:val="310D70"/><w:sz w:val="52"/><w:szCs w:val="52"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:color w:val="512DA8"/></w:rPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${media.map((_, k) => `<Relationship Id="rIdImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${k + 1}.png"/>`).join('')}</Relationships>`;
  const files = {
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'),
    'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(title)}</dc:title><dc:creator>Sipsara Knowledge Hub</dc:creator><dc:language>${lang}</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${ed.date}T00:00:00Z</dcterms:created></cp:coreProperties>`),
    'word/document.xml': strToU8(doc), 'word/styles.xml': strToU8(styles), 'word/footer1.xml': strToU8(footer),
    'word/_rels/document.xml.rels': strToU8(rels),
  };
  media.forEach((b, k) => { files[`word/media/image${k + 1}.png`] = new Uint8Array(b); });
  return Buffer.from(zipSync(files, { level: 9, mtime: new Date(`${ed.date}T00:00:00Z`) }));
}

// ── Main ──────────────────────────────────────────────────────────────────
async function main() {
  mkdirSync(outDir, { recursive: true });
  const ed = edition();
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'skh-manual-html-'));
  const jobs = [];
  for (const m of config.MANUALS) {
    if (only && m.key !== only) continue;
    for (const lang of ['en', 'si']) {
      const chs = chapters(m.key, lang);
      const title = lang === 'si' ? m.titleSi : m.titleEn;
      const md = `# ${title}\n\n*Sipsara Knowledge Hub · ${L[lang].generated} ${ed.date}*\n\n## ${L[lang].intro}\n\n${INTRO[lang](title)}\n\n${chs.map((c) => `<a id="a-${c.slug}"></a>\n\n${c.body}`).join('\n\n---\n\n')}\n`;
      writeFileSync(path.join(outDir, `${m.key}.${lang}.md`), md);
      if (wantDocx) writeFileSync(path.join(outDir, `${m.key}.${lang}.docx`), docx(m, lang, chs, ed));
      const file = path.join(tmp, `${m.key}.${lang}.html`);
      writeFileSync(file, html(m, lang, chs, ed));
      jobs.push({ file, out: path.join(outDir, `${m.key}.${lang}.pdf`), lang, title, chapters: chs.length });
      console.log(`${m.key}.${lang}: ${chs.length} chapters`);
    }
  }
  if (wantPdf && jobs.length) {
    await withBrowser(async (cdp) => { for (const j of jobs) { writeFileSync(j.out, await printPdf(cdp, j.file, j.lang, j.title)); console.log(`wrote ${path.relative(root, j.out)}`); } });
  }
  rmSync(tmp, { recursive: true, force: true });
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
