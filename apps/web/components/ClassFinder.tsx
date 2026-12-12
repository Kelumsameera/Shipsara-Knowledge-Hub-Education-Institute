'use client';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { SUBJECT_ALIASES, classDoc, classGrades, gradesIn, searchDoc, searchDocs } from '@skh/validation';
import type { PublicClass } from './ClassList';

interface Option { id: string; code?: string; nameEn: string; nameSi: string }
interface Course { slug: string; titleEn: string; titleSi: string | null; category?: string | null }
type Filters = { q: string; gradeId: string; subjectId: string; mode: string };
const fromParams = (p: URLSearchParams): Filters => ({ q: p.get('q') ?? '', gradeId: p.get('gradeId') ?? '', subjectId: p.get('subjectId') ?? '', mode: p.get('mode') ?? '' });
const toParams = (f: Filters) => new URLSearchParams(Object.entries(f).filter(([, v]) => v.trim())).toString();
type Suggestion = { key: string; kind: 'subject' | 'grade' | 'class' | 'course'; title: string; note?: string; value: string };
export type FinderLabels = Record<'search' | 'placeholder' | 'grade' | 'allGrades' | 'subject' | 'allSubjects' | 'mode' | 'allModes' | 'physical' | 'online' | 'hybrid' | 'submit' | 'clear' | 'suggestions' | 'class' | 'course' | 'count' | 'similar' | 'none' | 'noGrade' | 'title', string>;

/**
 * Class search: results and suggestions change while typing. The first result list is rendered on the server from the
 * address, and the form is a plain GET form, so it also works before (or without) JavaScript.
 * `cards` are server-rendered, one per class in the same order.
 */
export function ClassFinder({ classes, cards, grades, subjects, courses, si, initial, labels: L }: {
  classes: PublicClass[]; cards: ReactNode[]; grades: Option[]; subjects: Option[]; courses: Course[]; si: boolean; initial: Filters; labels: FinderLabels;
}) {
  const router = useRouter(); const listId = useId(); const input = useRef<HTMLInputElement>(null); const status = useRef<HTMLParagraphElement>(null);
  const address = useSearchParams().toString();
  const [f, setF] = useState<Filters>(initial);
  const [picked, setPicked] = useState('');
  const [open, setOpen] = useState(false); const [active, setActive] = useState(-1);
  const name = (o: { nameEn: string; nameSi: string | null }) => (si ? o.nameSi || o.nameEn : o.nameEn);

  // Keep the address in step, so a search can be shared and survives "back" and a language change.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined); const written = useRef<string[]>([]); const started = useRef(false);
  useEffect(() => {
    const now = toParams(fromParams(new URLSearchParams(address)));
    const mine = written.current.indexOf(now);
    if (mine >= 0) { written.current.splice(0, mine + 1); return; }
    const next = fromParams(new URLSearchParams(address));
    if (!started.current) {
      // Words typed or choices made before the script was ready are still in the fields.
      started.current = true;
      for (const el of input.current?.form?.elements ?? []) {
        const { name: key, value } = el as HTMLInputElement;
        if (key in next && value && value !== next[key as keyof Filters]) next[key as keyof Filters] = value;
      }
    }
    // The address changed from outside (menu link, back button): follow it.
    setF((was) => (toParams(was) === toParams(next) ? was : next));
  }, [address]);
  useEffect(() => {
    timer.current = setTimeout(() => {
      const p = toParams(f);
      if (p === toParams(fromParams(new URLSearchParams(window.location.search)))) return;
      written.current.push(p); window.history.replaceState(null, '', p ? `?${p}` : window.location.pathname);
    }, 300);
    return () => clearTimeout(timer.current);
  }, [f]);
  // Writing the address would cancel a page change that has just begun.
  useEffect(() => {
    const stop = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.('a')) clearTimeout(timer.current); };
    document.addEventListener('click', stop, true); return () => document.removeEventListener('click', stop, true);
  }, []);

  const index = useMemo(() => classes.map((c, i) => ({ c, i, doc: classDoc(c), grades: classGrades(c) })), [classes]);
  const courseIndex = useMemo(() => courses.map((c) => ({ c, doc: searchDoc([c.titleEn, c.titleSi, c.category], ['course පාඨමාලාව']) })), [courses]);
  type Row = (typeof index)[number];

  const { rows, similar, ungraded } = useMemo(() => {
    const grade = grades.find((g) => g.id === f.gradeId); const no = grade ? gradesIn(grade.nameEn)[0] : undefined;
    const subject = subjects.find((s) => s.id === f.subjectId);
    const tests: ((r: Row) => boolean)[] = [];
    if (grade) tests.push((r) => r.c.grade?.id === grade.id || (no !== undefined && r.grades.includes(no)));
    if (subject) tests.push((r) => (subject.code ? r.c.subject.code === subject.code : r.c.subject.nameEn === subject.nameEn));
    if (f.mode) tests.push((r) => r.c.mode === f.mode || r.c.mode === 'HYBRID');
    const inFilters = index.filter((r) => tests.every((ok) => ok(r)));
    const hit = searchDocs(f.q, inFilters, (r) => r.doc);
    let list = hit.items; let like = !hit.exact;
    if (!hit.exact || !list.length) {
      // Nothing fits everything chosen: the same words without the filters, else classes that fit most of the filters.
      const wide = tests.length ? searchDocs(f.q, index, (r) => r.doc) : hit;
      if (f.q.trim() && (wide.exact || !list.length)) list = wide.items;
      else if (!f.q.trim() && !list.length) list = index.map((r) => ({ r, n: tests.reduce((n, ok, i) => n + (ok(r) ? i + 1 : 0), 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.r);
      like = true;
    }
    if (picked) list = [...list].sort((a, b) => Number(b.c.id === picked) - Number(a.c.id === picked));
    // Courses such as "Little Coder" have no grade; a grade filter must not make them disappear without a word.
    const rest = grade && !f.q.trim() ? index.filter((r) => !r.c.grade && !r.grades.length && !list.includes(r) && tests.slice(1).every((ok) => ok(r))) : [];
    return { rows: list, similar: like && list.length > 0, ungraded: rest };
  }, [f, picked, index, grades, subjects]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!f.q.trim()) return [];
    const top = <T,>(items: T[], doc: (x: T) => ReturnType<typeof searchDoc>, n: number) => searchDocs(f.q, items, doc, false).items.slice(0, n);
    return [
      ...top(subjects, (s) => searchDoc([s.nameEn, s.nameSi, s.code, SUBJECT_ALIASES[s.code ?? '']]), 3).map((s) => ({ key: `s${s.id}`, kind: 'subject' as const, title: name(s), value: s.id })),
      ...top(grades, (g) => searchDoc([g.nameEn, g.nameSi, 'grade shreniya']), 3).map((g) => ({ key: `g${g.id}`, kind: 'grade' as const, title: name(g), value: g.id })),
      ...top(index, (r) => r.doc, 5).map(({ c }) => ({ key: `c${c.id}`, kind: 'class' as const, title: name(c), note: [si ? c.branch.nameSi || c.branch.name : c.branch.name, ...c.teachers.map((x) => (si ? x.teacher.fullNameSi || x.teacher.fullName : x.teacher.fullName))].join(' · '), value: c.id })),
      ...top(courseIndex, (x) => x.doc, 3).map(({ c }) => ({ key: `k${c.slug}`, kind: 'course' as const, title: si ? c.titleSi || c.titleEn : c.titleEn, value: c.slug })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `name` depends only on `si`
  }, [f.q, si, subjects, grades, index, courseIndex]);

  const show = open && suggestions.length > 0;
  const set = (patch: Partial<Filters>) => { setPicked(''); setF((x) => ({ ...x, ...patch })); };
  function choose(s: Suggestion) {
    setOpen(false); setActive(-1);
    // On a phone, put the keyboard away so the results can be seen.
    if (window.matchMedia('(pointer: coarse)').matches) input.current?.blur();
    if (s.kind === 'course') { clearTimeout(timer.current); return router.push(`/courses/${s.value}`); }
    if (s.kind === 'subject') return set({ q: '', subjectId: s.value });
    if (s.kind === 'grade') return set({ q: '', gradeId: s.value });
    setF({ q: s.title, gradeId: '', subjectId: '', mode: '' }); setPicked(s.value);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { if (show) { e.preventDefault(); setOpen(false); setActive(-1); } return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!suggestions.length) return;
      e.preventDefault(); setOpen(true);
      const n = suggestions.length; setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % n : a <= 0 ? n - 1 : a - 1));
    }
    // While a Sinhala keyboard is still composing a word, Enter belongs to the keyboard.
    if (e.key === 'Enter' && show && active >= 0 && !e.nativeEvent.isComposing) { e.preventDefault(); choose(suggestions[active]!); }
  }
  useEffect(() => { if (show && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' }); }, [active, show, listId]);
  const any = Object.values(f).some((v) => v.trim());
  const kind = { subject: L.subject, grade: L.grade, class: L.class, course: L.course };
  const cardsOf = (list: Row[], label: string) => <ul className="class-cards" aria-label={label}>{list.map((r) => cards[r.i])}</ul>;

  return (
    <>
      <form className="panel-soft class-finder" method="get" role="search" onSubmit={(e) => { e.preventDefault(); setOpen(false); input.current?.blur(); }}>
        <div className="class-finder-q">
          <label htmlFor="q">{L.search}</label>
          <div className="class-finder-box">
            <Search size={19} aria-hidden />
            <input ref={input} id="q" name="q" type="text" enterKeyHint="search" maxLength={80} value={f.q} placeholder={L.placeholder} autoComplete="off" autoCorrect="off" spellCheck={false}
              role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
              onChange={(e) => { set({ q: e.target.value }); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }} onKeyDown={onKey} />
            {f.q && <button type="button" className="class-finder-x" aria-label={L.clear} onClick={() => { set({ q: '' }); input.current?.focus(); }}><X size={18} aria-hidden /></button>}
          </div>
          <ul id={listId} role="listbox" aria-label={L.suggestions} className="class-finder-list" hidden={!show}>
            {suggestions.map((s, i) => (
              <li key={s.key} id={`${listId}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(s)}>
                <span><b>{s.title}</b>{s.note && <small>{s.note}</small>}</span><i>{kind[s.kind]}</i>
              </li>
            ))}
          </ul>
        </div>
        <div><label htmlFor="g">{L.grade}</label>
          <select id="g" name="gradeId" value={f.gradeId} onChange={(e) => set({ gradeId: e.target.value })}>
            <option value="">{L.allGrades}</option>{grades.map((g) => <option key={g.id} value={g.id}>{name(g)}</option>)}
          </select></div>
        <div><label htmlFor="s">{L.subject}</label>
          <select id="s" name="subjectId" value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
            <option value="">{L.allSubjects}</option>{subjects.map((s) => <option key={s.id} value={s.id}>{name(s)}</option>)}
          </select></div>
        <div><label htmlFor="m">{L.mode}</label>
          <select id="m" name="mode" value={f.mode} onChange={(e) => set({ mode: e.target.value })}>
            <option value="">{L.allModes}</option><option value="PHYSICAL">{L.physical}</option><option value="ONLINE">{L.online}</option><option value="HYBRID">{L.hybrid}</option>
          </select></div>
        <noscript><button className="btn btn-primary" type="submit">{L.submit}</button></noscript>
      </form>
      <div className="class-finder-status">
        <p role="status" ref={status} tabIndex={-1}>{rows.length === 0 ? L.none : similar ? L.similar : L.count.replace('#', String(rows.length))}</p>
        {any && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { set({ q: '', gradeId: '', subjectId: '', mode: '' }); status.current?.focus(); }}><X size={16} aria-hidden />{L.clear}</button>}
      </div>
      {rows.length > 0 && cardsOf(rows, L.title)}
      {ungraded.length > 0 && <><h2 className="class-finder-more">{L.noGrade}</h2>{cardsOf(ungraded, L.noGrade)}</>}
    </>
  );
}
