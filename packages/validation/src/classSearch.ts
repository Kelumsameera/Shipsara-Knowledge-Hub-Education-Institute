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
    .replace(/(^|[^a-z])(?:o\s*[/.]\s*l|o[\s\-/.]*levels?|ordinary\s+levels?)(?![a-z])/g, "$1ol")
    .replace(/(^|[^a-z])(?:a\s*[/.]\s*l|a[\s\-/.]*levels?|advanced\s+levels?)(?![a-z])/g, "$1advancedlevel")
    .replace(/සා\s*[/.]\s*පෙ/g, "සාපෙ").replace(/උ\s*[/.]\s*පෙ/g, "advancedlevel")
    .replace(/(\d)(?:st|nd|rd|th)(?![a-z])/g, "$1")
    .replace(/(\d)\s*(?:weni|veni|wana|vana|වන|වෙනි|වැනි)(?![\p{L}\p{M}])/gu, "$1 ")
    .replace(/ණ/g, "න").replace(/[නඞ]්(?=[ගකහ])/g, "ං").replace(/ළ/g, "ල").replace(/[ශෂ]/g, "ස").replace(/ී/g, "ි").replace(/ූ/g, "ු")
    // "English medium" is the language of teaching, not the subject English.
    .replace(/(?:english|ingrisi|ඉංග්රිසි)\s+(?:medium|මාධ්ය\p{M}*\S*)/gu, "enmedium")
    .replace(/(?:sinhala|singhala|සිංහල)\s+(?:medium|මාධ්ය\p{M}*\S*)/gu, "simedium")
    .replace(/(\d)(?=[^\d\s])|([^\d\s])(?=\d)/g, "$1$2 ")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** `strong` words identify an entry; `generic` words ("class", "grade") fit most entries and never count alone as a similarity. */
export interface SearchDoc { strong: string[]; generic: string[]; subject: string[] }
export function searchDoc(strong: (string | null | undefined)[], generic: string[] = [], subject: (string | null | undefined)[] = []): SearchDoc {
  const words = (list: (string | null | undefined)[]) => [...new Set(list.flatMap((s) => searchWords(s ?? "")))];
  const weak = words(generic); const main = words(subject);
  return { strong: words([...strong, ...subject]).filter((w) => !weak.includes(w)), generic: weak, subject: main };
}

/** Other names people type for a subject, by subject code. */
export const SUBJECT_ALIASES: Record<string, string> = {
  ENG: "english ingrisi ingreesi ingirisi language භාෂාව bashawa",
  SCI: "science vidyawa vidyava widyawa",
  SIN: "sinhala singhala language භාෂාව bashawa",
  PRIMARY: "primary prathamika siyalu wisaya wishaya vishaya visaya wisayan wishayan vishayan",
  ICT: "ict it computer pariganaka පරිගණක",
};

/** Sinhala spellings for places saved only in English. Used for matching, never shown. */
const PLACE_ALIASES: Record<string, string> = {
  kudalunuka: "කුඩාලුනුක කුඩාලුණුක",
  keselpotha: "කෙසෙල්පොත කැසෙල්පොත කෙසෙල්පොතා",
  thissapura: "තිස්සපුර තිස්සාපුර",
};

interface SearchableClass {
  code: string; nameEn: string; nameSi: string | null; mode: string; medium?: string | null;
  subject: { code?: string; nameEn: string; nameSi: string }; grade: { nameEn: string; nameSi: string } | null;
  branch: { name: string; nameSi: string | null }; teachers: { teacher: { fullName: string; fullNameSi: string | null } }[];
}
export const classGrades = (c: Pick<SearchableClass, "nameEn" | "nameSi" | "grade">) => gradesIn(c.grade?.nameEn, c.nameEn, c.nameSi);

export function classDoc(c: SearchableClass): SearchDoc {
  const grades = classGrades(c);
  return searchDoc(
    [
      c.nameEn, c.nameSi, c.code, c.grade?.nameEn, c.grade?.nameSi, grades.join(" "),
      c.branch.name, c.branch.nameSi, PLACE_ALIASES[c.branch.name.trim().toLowerCase()], ...c.teachers.flatMap((x) => [x.teacher.fullName, x.teacher.fullNameSi]),
      grades.includes(11) ? "O/L සා/පෙ සාමාන්‍ය පෙළ" : "", /cod(er|ing)/i.test(c.nameEn) ? "coding programming" : "",
    ],
    [
      "class classes panthi පන්ති පංති tuition ටියුෂන් teacher sir miss ගුරුවරයා ගුරුවරිය සර් මිස් ටීචර් medium මාධ්‍ය",
      c.medium === "ENGLISH" ? "english medium" : c.medium === "SINHALA" ? "sinhala medium" : "",
      grades.length ? "grade shreniya sreniya wasara vasara ශ්‍රේණිය වසර year" : "",
      c.mode === "PHYSICAL" ? "physical භෞතික" : c.mode === "ONLINE" ? "online onlain ඔන්ලයින් අන්තර්ජාල" : "physical online onlain hybrid භෞතික ඔන්ලයින් අන්තර්ජාල",
    ],
    [c.subject.nameEn, c.subject.nameSi, SUBJECT_ALIASES[c.subject.code ?? ""]],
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
function fit(token: string, word: string, fuzzy: boolean, generic = false): number {
  if (token === word) return 4;
  // Numbers are whole: "1" must not bring up Grade 10.
  if (/^\d+$/.test(token) || /^\d+$/.test(word)) return Number(token) === Number(word) ? 2 : 0;
  if (word.startsWith(token)) return 3;
  if (word.length >= 4 && token.startsWith(word)) return 2;
  if (token.length >= 3 && word.includes(token)) return 1.5;
  if (!fuzzy || token.length < 4) return 0;
  // "physics" is not a misspelt "physical": common words need nearly the whole word.
  if (generic) return within(token, word, 1) ? 1 : 0;
  const max = token.length >= 7 ? 2 : 1;
  return within(token, word, max) || (word.length > token.length && within(token, word.slice(0, token.length), max)) ? 1 : 0;
}

/**
 * Best matches first. `exact` is false when nothing contained every typed word and the list holds only similar entries:
 * first allowing spelling mistakes, then (with `loose`) entries that fit at least one of the words.
 */
export function searchDocs<T>(query: string, items: T[], docOf: (x: T) => SearchDoc, loose = true): { items: T[]; exact: boolean } {
  // "6-8" or "10/11" asks for any of those grades; classes covering all of them come first.
  let range: string[] = [];
  const rest = query.replace(/\d{1,2}(?:\s*[-–—/,&]\s*\d{1,2})+(?!\d)/, (m) => { range = gradesIn(`grade ${m}`).map(String); return range.length ? " " : m; });
  const tokens = searchWords(rest);
  if (!tokens.length && !range.length) return { items, exact: true };
  const run = (fuzzy: boolean, all: boolean) =>
    items
      .map((item, i) => {
        const d = docOf(item);
        // When only some words fit, the subject matters more than the grade or the place.
        const strong = tokens.map((t) => Math.max(0, ...d.strong.map((w) => fit(t, w, fuzzy) * (!all && d.subject.includes(w) ? 3 : 1))));
        const each = all ? tokens.map((t, k) => Math.max(strong[k]!, ...d.generic.map((w) => fit(t, w, fuzzy, true) / 2))) : strong;
        if (range.length) { const n = range.filter((g) => d.strong.includes(g)).length; each.push(n ? 2 + (2 * n) / range.length : 0); }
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
