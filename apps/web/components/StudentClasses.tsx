"use client";
import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n";
import { api, errorMessage } from "@/lib/api";
import { useToast } from "@/components/Ui";
import { CourseProgress } from "@/components/CourseProgress";

/** Every class the user may see; the list endpoint returns at most 100 per page. */
async function allClasses(): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; ; page++) {
    const r = await api<any[]>(`/classes?pageSize=100&page=${page}`);
    out.push(...r.data);
    if (!r.data.length || out.length >= (r.meta?.total ?? 0)) return out;
  }
}

/**
 * Classes (and through them, subjects) of one student: add, change, remove.
 * Every action is saved at once, separately from the details form around it; `onBusy` lets the dialog stay open meanwhile.
 */
export function StudentClasses({ student, canManage, onBusy }: { student: any; canManage: boolean; onBusy: (busy: boolean) => void }) {
  const t = useT(); const l = useLocale(); const toast = useToast();
  const [list, setList] = useState<any[]>(student.enrollments ?? []);
  const [classes, setClasses] = useState<any[] | null>(null);
  // "" = closed, "new" = adding, otherwise the id of the class being replaced.
  const [picking, setPicking] = useState(""); const [removing, setRemoving] = useState("");
  const [subjectId, setSubjectId] = useState(""); const [classId, setClassId] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const nameOf = (x: any): string => (x ? (l === "si" ? x.nameSi || x.nameEn : x.nameEn) : "");
  const active = student.status === "ACTIVE";
  const heading = useRef<HTMLHeadingElement>(null);

  async function loadClasses() {
    try { setClasses((await allClasses()).filter((c) => c.isActive)); } catch (e) { setErr(errorMessage(e, t)); }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (canManage && active) void loadClasses(); }, [canManage, active]);

  const free = (classes ?? []).filter((c) => !list.some((e) => e.class.id === c.id));
  const subjects = [...new Map(free.map((c) => [c.subjectId, c.subject])).entries()].sort((a, b) => nameOf(a[1]).localeCompare(nameOf(b[1])));
  // The student's own grade first.
  const options = free.filter((c) => c.subjectId === subjectId)
    .sort((a, b) => Number(b.gradeId === student.grade?.id) - Number(a.gradeId === student.grade?.id) || nameOf(a).localeCompare(nameOf(b)));
  const optionLabel = (c: any) => [nameOf(c), nameOf(c.grade), c.code, c.activeEnrollments >= c.capacity ? t("sc.full") : ""].filter(Boolean).join(" · ");

  function open(which: string) { setPicking(which); setRemoving(""); setSubjectId(""); setClassId(""); setErr(""); if (which && !classes) void loadClasses(); }
  /** The pressed button disappears, so keyboard focus goes back to the section. */
  function closeAll() { open(""); heading.current?.focus(); }
  async function refresh() {
    const r = await api<any>(`/students/${student.id}`);
    setList(r.data.enrollments ?? []);
  }
  async function run(work: () => Promise<void>) {
    setBusy(true); onBusy(true); setErr("");
    try { await work(); } catch (e) { setErr(errorMessage(e, t)); }
    // Also after a failure: a change has two steps and the first may have been saved.
    try { await refresh(); } catch { /* the message above already covers a lost connection */ }
    if (active) await loadClasses(); // free seats changed
    setBusy(false); onBusy(false);
  }
  const save = () => run(async () => {
    const old = picking;
    const r = await api<{ status: string }>(`/students/${student.id}/enrollments`, { method: "POST", body: { classId } });
    closeAll();
    const waiting = r.data.status === "WAITLISTED";
    // Never give up a seat for a place on a waiting list.
    if (waiting && list.some((e) => e.class.id === old && e.status === "ACTIVE")) { toast(true, t("sc.waitlistedKept")); return; }
    if (old !== "new") await api(`/students/${student.id}/enrollments/${old}`, { method: "DELETE" });
    toast(true, t(waiting ? "sc.waitlisted" : "dt.saved"));
  });
  const remove = (id: string) => run(async () => {
    await api(`/students/${student.id}/enrollments/${id}`, { method: "DELETE" });
    closeAll(); toast(true, t("sc.removed"));
  });

  const picker = (
    <div className="form-grid" style={{ margin: ".5rem 0" }}>
      <label>{t("sc.subject")}
        <select autoFocus value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setClassId(""); }} disabled={!classes || busy}>
          <option value="">{classes ? t("st.choose") : t("web.loading")}</option>
          {subjects.map(([id, s]) => <option key={id} value={id}>{nameOf(s)}</option>)}
        </select></label>
      <label>{t("sc.class")}
        <select value={classId} onChange={(e) => setClassId(e.target.value)} disabled={!subjectId || busy}>
          <option value="">{t("st.choose")}</option>
          {options.map((c) => <option key={c.id} value={c.id}>{optionLabel(c)}</option>)}
        </select></label>
      {classes && !free.length && <p className="muted" style={{ gridColumn: "1 / -1", margin: 0 }}>{t("sc.noneLeft")}</p>}
      <div className="row" style={{ gridColumn: "1 / -1" }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={!classId || busy} onClick={() => void save()}>{t(picking === "new" ? "sc.add" : "sc.change")}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={closeAll}>{t("actions.cancel")}</button>
      </div>
    </div>
  );

  return (
    <section aria-busy={busy}>
      <h3 ref={heading} tabIndex={-1} style={{ fontSize: "1rem", marginBottom: ".25rem" }}>{t("sc.title")}</h3>
      {canManage && <p className="muted" style={{ marginTop: 0 }}>{t(active ? "sc.hint" : "sc.notActive")}</p>}
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {!list.length && <p className="muted">{t("sc.none")}</p>}
      <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {list.map((e) => (
          <li key={e.class.id} style={{ padding: ".4rem 0", borderBottom: "1px solid var(--line, #e5e7eb)" }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span><strong>{nameOf(e.class)}</strong> · {nameOf(e.class.subject)}{e.status === "WAITLISTED" ? ` (${t("st.classWaiting")})` : ""}</span>
              {canManage && removing !== e.class.id && picking !== e.class.id && (
                <span className="row">
                  {active && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`${t("sc.change")} ${nameOf(e.class)}`} onClick={() => open(e.class.id)}><Pencil size={13} aria-hidden />{t("sc.change")}</button>}
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`${t("sc.remove")} ${nameOf(e.class)}`} onClick={() => { open(""); setRemoving(e.class.id); }}><Trash2 size={13} aria-hidden />{t("sc.remove")}</button>
                </span>)}
            </div>
            {e.status === "ACTIVE" && <CourseProgress enrollment={e} name={nameOf(e.class)} />}
            {removing === e.class.id && (
              <div className="row" role="group" aria-label={t("sc.confirm")} style={{ marginTop: ".35rem" }}>
                <span>{t("sc.confirm")}</span>
                <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => void remove(e.class.id)}>{t("sc.remove")}</button>
                <button type="button" className="btn btn-ghost btn-sm" autoFocus disabled={busy} onClick={closeAll}>{t("actions.cancel")}</button>
              </div>)}
            {picking === e.class.id && picker}
          </li>))}
      </ul>
      {canManage && active && (picking === "new" ? picker : (
        <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: ".5rem" }} disabled={busy} onClick={() => open("new")}><Plus size={14} aria-hidden />{t("sc.add")}</button>))}
    </section>
  );
}
