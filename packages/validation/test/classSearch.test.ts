import { describe, expect, it } from "vitest";
import { classDoc, classGrades, gradesIn, searchDoc, searchDocs } from "../src";

const ENG = { code: "ENG", nameEn: "English", nameSi: "ඉංග්‍රීසි" }, SCI = { code: "SCI", nameEn: "Science", nameSi: "විද්‍යාව" };
const ICT = { code: "ICT", nameEn: "Information and Communication Technology", nameSi: "තොරතුරු හා සන්නිවේදන තාක්ෂණය" };
const cls = (nameEn: string, nameSi: string, subject: typeof ENG, mode = "PHYSICAL", grade: { nameEn: string; nameSi: string } | null = null) => ({
  code: "X", nameEn, nameSi, mode, medium: nameEn.includes("1–2") ? "ENGLISH" : "SINHALA", subject, grade, branch: { name: "Kudalunuka", nameSi: null }, teachers: [{ teacher: { fullName: "Demo Perera", fullNameSi: "ඩෙමෝ පෙරේරා" } }],
});
const list = [
  cls("English – Grade 1–2", "ඉංග්‍රීසි – 1–2 ශ්‍රේණිය", ENG),
  cls("English – Grade 5", "ඉංග්‍රීසි – 5 ශ්‍රේණිය", ENG, "PHYSICAL", { nameEn: "Grade 5", nameSi: "5 ශ්‍රේණිය" }),
  cls("English – Grade 10/11 (Online)", "ඉංග්‍රීසි – 10/11 ශ්‍රේණිය (Online)", ENG, "ONLINE"),
  cls("Science – Grade 10/11", "විද්‍යාව – 10/11 ශ්‍රේණිය", SCI),
  cls("Little Coder", "Little Coder", ICT),
  cls("MS Office and Multimedia Course – Batch 01", "MS Office and Multimedia Course – Batch 01", ICT),
];
const find = (q: string) => searchDocs(q, list, classDoc).items.map((c) => c.nameEn);

describe("class grades", () => {
  it("reads single grades, lists and ranges", () => {
    expect(gradesIn("English – Grade 10/11")).toEqual([10, 11]);
    expect(gradesIn("English – Grade 6–8")).toEqual([6, 7, 8]);
    expect(gradesIn("සිංහල – 6/7/8 ශ්‍රේණිය")).toEqual([6, 7, 8]);
    expect(gradesIn("Grade 11 (O/L)")).toEqual([11]);
    expect(gradesIn("MS Office – Batch 01", null)).toEqual([]);
    expect(classGrades(list[1]!)).toEqual([5]);
  });
});

describe("class search", () => {
  it("finds classes that cover several grades", () => {
    expect(find("grade 11")).toEqual(["English – Grade 10/11 (Online)", "Science – Grade 10/11"]);
    expect(find("10 ශ්‍රේණිය විද්‍යාව")).toEqual(["Science – Grade 10/11"]);
    expect(find("O/L science")).toEqual(["Science – Grade 10/11"]);
  });
  it("does not confuse grade 1 with grade 10", () => expect(find("grade 1")).toEqual(["English – Grade 1–2"]));
  it("matches while a word is being typed", () => {
    expect(find("sci")).toEqual(["Science – Grade 10/11"]);
    expect(find("ඉං")).toHaveLength(3);
    expect(find("e")).toHaveLength(3);
  });
  it("works with and without the Sinhala joiner, and with common spellings", () => {
    expect(find("ඉංග්රීසි")).toHaveLength(3);
    expect(find("ඉන්ග්‍රීසි")).toHaveLength(3);
    expect(find("ingrisi 5")).toEqual(["English – Grade 5"]);
    expect(find("grade5 english")).toEqual(["English – Grade 5"]);
  });
  it("finds by other names, mode and teacher", () => {
    expect(find("computer")).toHaveLength(2);
    expect(find("coding")).toEqual(["Little Coder"]);
    expect(find("online english")).toEqual(["English – Grade 10/11 (Online)"]);
    expect(find("perera")).toHaveLength(6);
  });
  it("offers similar classes for mistakes and partial matches, and nothing for unrelated words", () => {
    expect(searchDocs("scince", list, classDoc)).toEqual({ items: [list[3]], exact: false });
    expect(find("science grade 5")).toContain("Science – Grade 10/11");
    expect(find("guitar class")).toEqual([]);
  });
  it("understands exam levels, mediums, places and ordinals", () => {
    expect(find("o level science")).toEqual(["Science – Grade 10/11"]);
    expect(find("ordinary level")).toHaveLength(2);
    expect(find("a/l")).toEqual([]);
    expect(find("english medium")).toEqual(["English – Grade 1–2"]);
    expect(searchDocs("ඉංග්‍රීසි මාධ්‍යය", list, classDoc)).toEqual({ items: [list[0]], exact: true });
    expect(find("කුඩාලුණුක")).toHaveLength(6);
    expect(find("11 වන ශ්‍රේණිය")).toHaveLength(2);
    expect(searchDocs("english language", list, classDoc).exact).toBe(true);
  });
  it("treats a range as any of its grades, widest cover first", () => {
    expect(find("english 2-5")).toEqual(["English – Grade 5", "English – Grade 1–2"].sort());
    expect(find("english 10/11")[0]).toBe("English – Grade 10/11 (Online)");
  });
  it("keeps similar results relevant", () => {
    expect(find("maths grade 10")).toEqual(["English – Grade 10/11 (Online)", "Science – Grade 10/11"]);
    expect(find("grade 12")).toEqual([]);
    expect(find("physics")).toEqual([]);
    expect(find("physcal")).toHaveLength(5);
    expect(find("science grade 5")[0]).toBe("Science – Grade 10/11");
  });
  it("accepts the common misspelling of Sinhala", () =>
    expect(searchDocs("සින්හල", [1], () => searchDoc(["සිංහල"])).items).toEqual([1]));
  it("returns everything for an empty query and can stay strict", () => {
    expect(find("  ")).toHaveLength(6);
    expect(searchDocs("english zzzz", [1], () => searchDoc(["English"]), false).items).toEqual([]);
  });
});
