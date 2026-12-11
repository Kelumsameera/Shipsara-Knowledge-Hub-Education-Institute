import { describe, expect, it } from 'vitest';
import { canDownloadManual, canViewHelp, renderMarkdown, safeUrl, HELP_CONTEXTS, MANUALS } from '@skh/config';

const art = (o: Partial<Parameters<typeof canViewHelp>[0]> = {}) => ({ status: 'PUBLISHED', visibility: 'RESTRICTED', roles: [], permissions: [], ...o } as Parameters<typeof canViewHelp>[0]);

describe('help visibility', () => {
  it('never shows drafts or archived articles, even public ones to admins', () => {
    for (const status of ['DRAFT', 'ARCHIVED'] as const) {
      expect(canViewHelp(art({ status, visibility: 'PUBLIC' }), { authenticated: true, role: 'SUPER_ADMIN', permissions: ['docs.manage'] })).toBe(false);
    }
  });
  it('public needs no login; signed-in needs a session', () => {
    expect(canViewHelp(art({ visibility: 'PUBLIC' }), { authenticated: false })).toBe(true);
    expect(canViewHelp(art({ visibility: 'SIGNED_IN' }), { authenticated: false })).toBe(false);
    expect(canViewHelp(art({ visibility: 'SIGNED_IN' }), { authenticated: true, role: 'STUDENT' })).toBe(true);
  });
  it('restricted follows role or permission', () => {
    const a = art({ roles: ['TEACHER'], permissions: ['finance.read'] });
    expect(canViewHelp(a, { authenticated: true, role: 'STUDENT', permissions: [] })).toBe(false);
    expect(canViewHelp(a, { authenticated: true, role: 'TEACHER' })).toBe(true);
    expect(canViewHelp(a, { authenticated: true, role: 'ASSISTANT_TEACHER' })).toBe(true);
    expect(canViewHelp(a, { authenticated: true, role: 'RECEPTIONIST', permissions: ['finance.read'] })).toBe(true);
    expect(canViewHelp(a, { authenticated: false, role: 'TEACHER' })).toBe(false);
  });
  it('manual downloads follow audiences', () => {
    expect(canDownloadManual('public', { authenticated: false })).toBe(true);
    expect(canDownloadManual('teacher', { authenticated: false })).toBe(false);
    expect(canDownloadManual('teacher', { authenticated: true, role: 'PARENT' })).toBe(false);
    expect(canDownloadManual('teacher', { authenticated: true, role: 'TEACHER' })).toBe(true);
    expect(canDownloadManual('super-admin', { authenticated: true, role: 'INSTITUTE_ADMIN', permissions: ['docs.manage'] })).toBe(true);
    expect(canDownloadManual('nope', { authenticated: true, role: 'SUPER_ADMIN' })).toBe(false);
    expect(new Set(MANUALS.map((m) => m.key)).size).toBe(MANUALS.length);
    expect(Object.keys(HELP_CONTEXTS).length).toBeGreaterThanOrEqual(16);
  });
});

describe('safe markdown', () => {
  const html = (s: string) => renderMarkdown(s).html;
  it('escapes raw HTML and scripts', () => {
    const h = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)> **b**');
    expect(h).not.toMatch(/<script|<img src=x|onerror=alert\(1\)>/i);
    expect(h).toContain('&lt;script&gt;');
    expect(h).toContain('<strong>b</strong>');
  });
  it('drops dangerous link and image URLs', () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html;base64,xx', '//evil.example', 'vbscript:x']) {
      expect(safeUrl(u)).toBeNull();
      expect(html(`[x](${u}) ![y](${u})`)).not.toMatch(/href=|src=/);
    }
    expect(html('[ok](https://example.com)')).toContain('rel="noopener noreferrer nofollow"');
    expect(html('[in](/help/a)')).toContain('href="/help/a"');
  });
  it('cannot break out of attributes', () => {
    const h = html('[x](https://a.example/"onmouseover="alert(1))');
    expect(h).not.toContain('"onmouseover="');
  });
  it('renders headings, lists, tables, code and callouts', () => {
    const r = renderMarkdown('# Title\n\n## දළ විශ්ලේෂණය\n\n- a\n- b\n\n1. one\n2. two\n\n| A | B |\n|---|---|\n| 1 | <b>2</b> |\n\n```\n<x>\n```\n\n> **Warning** careful');
    expect(r.headings.map((h) => h.level)).toEqual([1, 2]);
    expect(r.headings[1]!.id).toBe('දළ-විශ්ලේෂණය');
    expect(r.html).toContain('<ul><li>a</li><li>b</li></ul>');
    expect(r.html).toContain('<ol>');
    expect(r.html).toContain('<td>&lt;b&gt;2&lt;/b&gt;</td>');
    expect(r.html).toContain('<pre><code>&lt;x&gt;</code></pre>');
    expect(r.html).toContain('callout-warn');
  });
});
