import Link from 'next/link';
import { ChevronDown } from 'lucide-react';

/** Inline **bold** and [text](https://… or /path) links; everything else is plain text (no HTML from the CMS). */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]*\))/g);
  return <>{parts.map((part, i) => {
    const b = /^\*\*(.+)\*\*$/.exec(part); if (b) return <strong key={i}>{b[1]}</strong>;
    const a = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (a) return a[2].startsWith('/') ? <Link key={i} href={a[2]}>{a[1]}</Link> : <a key={i} href={a[2]} target="_blank" rel="noopener noreferrer">{a[1]}</a>;
    return part;
  })}</>;
}

export type Block = { kind: 'h2' | 'h3' | 'p' | 'ul' | 'ol' | 'note'; text: string; items?: string[] };
export function parse(body: string): Block[] {
  // A heading line always starts its own block, even without a blank line around it.
  const text = body.replace(/\r\n/g, '\n').replace(/^(#{2,3} .+)$/gm, '\n$1\n');
  return text.trim().split(/\r?\n(?:[ \t]*\r?\n)+/).map((block): Block => {
    const h = /^(#{2,3}) (.+)$/.exec(block.trim());
    if (h) return { kind: h[1] === '##' ? 'h2' : 'h3', text: h[2] };
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.every((l) => l.startsWith('- '))) return { kind: 'ul', text: '', items: lines.map((l) => l.slice(2)) };
    if (lines.every((l) => /^\d+\. /.test(l))) return { kind: 'ol', text: '', items: lines.map((l) => l.replace(/^\d+\. /, '')) };
    if (lines.every((l) => l.startsWith('> '))) return { kind: 'note', text: lines.map((l) => l.slice(2)).join('\n') };
    return { kind: 'p', text: block.trim() };
  });
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => {
    if (b.kind === 'h2') return <h2 key={i}>{b.text}</h2>;
    if (b.kind === 'h3') return <h3 key={i}>{b.text}</h3>;
    if (b.kind === 'ul') return <ul key={i} className="cms-list">{b.items!.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
    if (b.kind === 'ol') return <ol key={i} className="cms-steps">{b.items!.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
    if (b.kind === 'note') return <aside key={i} className="cms-note"><Inline text={b.text} /></aside>;
    return <p key={i} style={{ whiteSpace: 'pre-line' }}><Inline text={b.text} /></p>;
  })}</>;
}

/** FAQ: "## Topic" groups, "### Question" followed by answer blocks → accessible <details> accordions. */
export function Faq({ blocks }: { blocks: Block[] }) {
  const out: React.ReactNode[] = []; let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.kind === 'h3') {
      const answer: Block[] = []; i++;
      while (i < blocks.length && blocks[i].kind !== 'h3' && blocks[i].kind !== 'h2') answer.push(blocks[i++]);
      out.push(<details key={`q${i}`} className="cms-faq"><summary>{b.text}<ChevronDown size={18} aria-hidden /></summary><div><Blocks blocks={answer} /></div></details>);
    } else { out.push(<Blocks key={`b${i}`} blocks={[b]} />); i++; }
  }
  return <>{out}</>;
}

/** Questions and plain-text answers of the FAQ page, for the home page and for search engines. */
export function faqItems(body: string): { question: string; blocks: Block[]; answer: string }[] {
  const out: { question: string; blocks: Block[]; answer: string }[] = [];
  let open: { question: string; blocks: Block[]; answer: string } | null = null;
  for (const b of parse(body)) {
    if (b.kind === 'h3') out.push(open = { question: b.text, blocks: [], answer: '' });
    else if (b.kind === 'h2') open = null;
    else if (open) { open.blocks.push(b); open.answer = plain(`${open.answer} ${b.text} ${(b.items ?? []).join('. ')}`); }
  }
  return out.filter((x) => x.answer);
}
/** Text without the simple formatting marks; links keep their words. */
export const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_`>]+/g, ' ').replace(/\s+/g, ' ').trim();
