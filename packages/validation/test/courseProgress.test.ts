import { describe, expect, it } from "vitest";
import { courseProgress } from "../src/courseProgress";

const at = (s: string) => new Date(`${s}T06:00:00Z`);
const cls = { startDate: "2026-01-05T00:00:00.000Z", durationMonths: 6 };
const joined = "2026-03-10T05:00:00.000Z";

describe("courseProgress", () => {
  it("needs a duration", () => {
    expect(courseProgress({ startDate: "2026-01-05", durationMonths: null }, joined)).toBeNull();
  });
  it("counts from the class start date, not the join date", () => {
    expect(courseProgress(cls, joined, at("2026-04-05"))).toEqual({ state: "RUNNING", start: "2026-01-05", end: "2026-07-04", percent: 49, month: 4, months: 6 });
  });
  it("counts from the join date when the class has no start date", () => {
    expect(courseProgress({ durationMonths: 2 }, joined, at("2026-03-10"))).toMatchObject({ state: "RUNNING", start: "2026-03-10", end: "2026-05-09", percent: 0, month: 1 });
  });
  it("uses the Colombo day for the join date and for today", () => {
    expect(courseProgress({ durationMonths: 1 }, "2026-03-10T20:00:00Z", at("2026-03-12"))?.start).toBe("2026-03-11");
    expect(courseProgress(cls, joined, new Date("2026-01-04T19:00:00Z"))?.state).toBe("RUNNING");
  });
  it("is upcoming before the start and done after the last day", () => {
    expect(courseProgress(cls, joined, at("2026-01-04"))).toMatchObject({ state: "UPCOMING", percent: 0, month: 0 });
    expect(courseProgress(cls, joined, at("2026-07-04"))).toMatchObject({ state: "RUNNING", percent: 99, month: 6 });
    expect(courseProgress(cls, joined, at("2026-07-05"))).toMatchObject({ state: "DONE", percent: 100, month: 6 });
  });
  it("handles months without a 31st", () => {
    const c = { startDate: "2026-01-31", durationMonths: 2 };
    expect(courseProgress(c, joined, at("2026-02-28"))).toMatchObject({ month: 2, end: "2026-03-30" });
  });
});
