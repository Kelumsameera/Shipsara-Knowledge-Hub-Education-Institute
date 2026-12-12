/**
 * Class search for the public site: understands Sinhala, English and romanised Sinhala, partly typed words,
 * small spelling mistakes, and classes that cover several grades ("Grade 10/11") and so have no single grade saved.
 */

/** Grades in a class name: "Grade 10/11" → [10, 11]; "Grade 6–8" → [6, 7, 8]; "Little Coder" → []. */
export function gradesIn(...names: (string | null | undefined)[]): number[] {
  const out = new Set<number>();
  const LIST = "(\\d{1,2}(?:\\s*[-–—/,&]\\s*\\d{1,2})*)(?!\\d)";
  for (const raw of names) {
    const s = (raw ?? "").replace(/[‌‍]/g, "");
    const m = s.match(new RegExp(`grades?\\s*${LIST}`, "i")) ?? s.match(new RegExp(`(?:^|\\D)${LIST}\\s*ශ්රේණි`));
    if (!m) continue;
    for (const part of m[1]!.split(/[/,&]/)) {
      const [a, b = a] = part.split(/[-–—]/).map(Number);
      for (let g = a!; g <= Math.min(b!, 13); g++) out.add(g);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Lower case, no joiners, and letters that are often typed for one another made equal. */
export function searchWords(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‌‍]/g, "")
    .replace(/(^|[^a-z])o\s*[/.]\s*l(?![a-z])/g, "$1ol")
    .replace(/සා\s*[/.]\s*පෙ/g, "සාපෙ")
    .replace(/(\d)(?:st|nd|rd|th)(?![a-z])/g, "$1")
    .replace(/[නඞ]්(?=[ගක])/g, "ං")
    .replace(/ණ/g, "න").replace(/ළ/g, "ල").replace(/[ශෂ]/g, "ස").replace(/ී/g, "ි").replace(/ූ/g, "ු")
    .replace(/(\d)(?=[^\d\s])|([^\d\s])(?=\d)/g, "$1$2 ")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** `strong` words identify an entry; `generic` words ("class", "grade") fit most entries and never count alone as a similarity. */
export interface SearchDoc { strong: string[]; generic: string[] }
export const searchDoc = (strong: (string | null | undefined)[], generic: string[] = []): SearchDoc => ({
  strong: [...new Set(strong.flatMap((s) => searchWords(s ?? "")))],
  generic: [...new Set(generic.flatMap(searchWords))],
});

/** Other names people type for a subject, by subject code. */
export const SUBJECT_ALIASES: Record<string, string> = {
  ENG: "english ingrisi ingreesi ingirisi",
  SCI: "science vidyawa vidyava widyawa",
  SIN: "sinhala singhala",
  PRIMARY: "primary prathamika siyalu",
  ICT: "ict it computer pariganaka පරිගණක",
};

interface SearchableClass {
  code: string; nameEn: string; nameSi: string | null; mode: string;
  subject: { code?: string; nameEn: string; nameSi: string }; grade: { nameEn: string; nameSi: string } | null;
  branch: { name: string; nameSi: string | null }; teachers: { teacher: { fullName: string; fullNameSi: string | null } }[];
}
export const classGrades = (c: Pick<SearchableClass, "nameEn" | "nameSi" | "grade">) => gradesIn(c.grade?.nameEn, c.nameEn, c.nameSi);

export function classDoc(c: SearchableClass): SearchDoc {
  const grades = classGrades(c);
  return searchDoc(
    [
      c.nameEn, c.nameSi, c.code, c.subject.nameEn, c.subject.nameSi, SUBJECT_ALIASES[c.subject.code ?? ""], c.grade?.nameEn, c.grade?.nameSi, grades.join(" "),
      c.branch.name, c.branch.nameSi, ...c.teachers.flatMap((x) => [x.teacher.fullName, x.teacher.fullNameSi]),
      grades.includes(11) ? "O/L සා/පෙ සාමාන්‍ය පෙළ" : "", /cod(er|ing)/i.test(c.nameEn) ? "coding programming" : "",
    ],
    [
      "class classes panthi පන්ති පංති teacher sir miss", grades.length ? "grade shreniya sreniya ශ්‍රේණිය වසර year" : "",
      c.mode === "PHYSICAL" ? "physical භෞතික" : c.mode === "ONLINE" ? "online ඔන්ලයින්" : "physical online hybrid භෞතික ඔන්ලයින්",
    ],
  );
}

/** Edit distance, stopping early once it is larger than `max`. */
function within(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...row) > max) return false;
    prev = row;
  }
  return prev[b.length]! <= max;
}

/** How well one typed word fits one known word; 0 = not at all. */
function fit(token: string, word: string, fuzzy: boolean): number {
  if (token === word) return 4;
  // Numbers are whole: "1" must not bring up Grade 10.
  if (/^\d+$/.test(token) || /^\d+$/.test(word)) return Number(token) === Number(word) ? 2 : 0;
  if (word.startsWith(token)) return 3;
  if (word.length >= 4 && token.startsWith(word)) return 2;
  if (token.length >= 3 && word.includes(token)) return 1.5;
  if (!fuzzy || token.length < 4) return 0;
  const max = token.length >= 7 ? 2 : 1;
  return within(token, word, max) || (word.length > token.length && within(token, word.slice(0, token.length), max)) ? 1 : 0;
}

/**
 * Best matches first. `exact` is false when nothing contained every typed word and the list holds only similar entries:
 * first allowing spelling mistakes, then (with `loose`) entries that fit at least one of the words.
 */
export function searchDocs<T>(query: string, items: T[], docOf: (x: T) => SearchDoc, loose = true): { items: T[]; exact: boolean } {
  const tokens = searchWords(query);
  if (!tokens.length) return { items, exact: true };
  const run = (fuzzy: boolean, all: boolean) =>
    items
      .map((item, i) => {
        const d = docOf(item);
        const strong = tokens.map((t) => Math.max(0, ...d.strong.map((w) => fit(t, w, fuzzy))));
        const each = all ? tokens.map((t, k) => Math.max(strong[k]!, ...d.generic.map((w) => fit(t, w, fuzzy) / 2))) : strong;
        const ok = all ? each.every((s) => s > 0) : each.some((s) => s > 0);
        return { item, i, score: ok ? each.reduce((a, b) => a + b, 0) : 0 };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map((r) => r.item);
  const strict = run(false, true);
  if (strict.length) return { items: strict, exact: true };
  const near = run(true, true);
  return { items: near.length || !loose ? near : run(true, false), exact: false };
}
