"use client";
import { courseProgress } from "@skh/validation";
import { useT } from "@/lib/i18n";

type Enrollment = { status: string; enrolledAt: string; class: { startDate?: string | null; durationMonths?: number | null } };
type T = ReturnType<typeof useT>;

/** "Month 3 of 6 · 45%", or why there is nothing to measure yet. */
export function progressText(e: Enrollment, t: T): string {
  if (e.status !== "ACTIVE") return t("st.classWaiting");
  const p = courseProgress(e.class, e.enrolledAt);
  if (!p) return t("st.noDuration");
  if (p.state === "UPCOMING") return t("st.courseUpcoming", { date: p.start });
  if (p.state === "DONE") return t("st.courseDone");
  return `${t("st.courseMonth", { n: p.month, total: p.months })} · ${p.percent}%`;
}

/** How far one student is through one class, with its first and last day. */
export function CourseProgress({ enrollment, name }: { enrollment: Enrollment; name: string }) {
  const t = useT();
  const p = enrollment.status === "ACTIVE" ? courseProgress(enrollment.class, enrollment.enrolledAt) : null;
  const text = progressText(enrollment, t);
  if (!p) return <small className="muted">{text}</small>;
  return (
    <div className="course-progress">
      <div className={`course-progress-bar${p.state === "DONE" ? " is-done" : ""}`} role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.percent} aria-valuetext={text}>
        <span style={{ width: `${p.percent}%` }} />
      </div>
      <small>{text}</small>
      <small className="muted">{p.start} – {p.end}</small>
    </div>
  );
}
