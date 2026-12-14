"use client";
import { useEffect, useState } from "react";
import { Image, Pencil, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { GuardianEditDialog } from "@/components/GuardianEdit";
import { StudentClasses } from "@/components/StudentClasses";
import { CourseProgress, progressText } from "@/components/CourseProgress";
import { useLocale, useT } from "@/lib/i18n";
import { api, errorMessage, fetchPrivateDataUrl } from "@/lib/api";
import { PortalShell, can, useMe } from "@/components/Portal";
import { DataTable, type Column } from "@/components/DataTable";
import { Dialog, useToast } from "@/components/Ui";

const STATUSES = [
  "APPLICANT",
  "ACTIVE",
  "SUSPENDED",
  "WITHDRAWN",
  "ALUMNI",
  "REJECTED",
];
const TONE: Record<string, string> = {
  ACTIVE: "chip-ok",
  APPLICANT: "chip-warn",
  SUSPENDED: "chip-bad",
  REJECTED: "chip-bad",
};

function ConsentDialog({
  student,
  onClose,
  onDone,
}: {
  student: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [granted, setGranted] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    api<{
      consents: { type: string; granted: boolean; revokedAt: string | null }[];
    }>(`/students/${student.id}`)
      .then((r) => {
        if (!live) return;
        const current = r.data.consents.find((x) => x.type === "RECORDING");
        setGranted(current?.granted === true && current.revokedAt === null);
      })
      .catch((e) => {
        if (live) setErr(e);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [student.id]);
  async function save() {
    if (granted === null) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/students/${student.id}/consent`, {
        method: "POST",
        body: { type: "RECORDING", granted },
      });
      toast(true, t("dt.saved"));
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("st.consentTitle")}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("actions.cancel")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={save}
            disabled={busy || loading || granted === null}
          >
            {t("actions.save")}
          </button>
        </>
      }
    >
      {err != null && (
        <div className="alert alert-bad" role="alert">
          {errorMessage(err, t)}
        </div>
      )}
      <p className="muted">
        {student.fullNameEn} · {t("web.recordingConsent")}
      </p>
      {!loading && granted !== null && (
        <label
          className="opt-row"
          style={{ gap: ".6rem", justifyContent: "flex-start" }}
        >
          <input
            type="checkbox"
            checked={granted}
            onChange={(e) => setGranted(e.target.checked)}
            style={{ width: "auto", minHeight: 0 }}
          />
          {granted ? t("st.consentGranted") : t("st.consentRevoked")}
        </label>
      )}
    </Dialog>
  );
}

function StudentPhotoDialog({
  student,
  onClose,
  onDone,
}: {
  student: any;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [existingUrl, setExistingUrl] = useState("");
  const [hasPhoto, setHasPhoto] = useState(false);
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [cropZoom, setCropZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setExistingUrl("");
    setHasPhoto(false);
    void fetchPrivateDataUrl(`/api/v1/students/${student.id}/photo`)
      .then((dataUrl) => {
        if (!active) return;
        setExistingUrl(dataUrl);
        setHasPhoto(true);
      })
      .catch(() => {
        if (!active) return;
        setExistingUrl("");
        setHasPhoto(false);
      });
    return () => { active = false; };
  }, [student.id]);
  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function save() {
    if (!file || !previewUrl) return;
    setBusy(true);
    setErr(null);
    try {
      const image = new window.Image();
      image.src = previewUrl;
      await image.decode();
      const side = Math.min(image.naturalWidth, image.naturalHeight) / cropZoom;
      const centerX = side / 2 + (image.naturalWidth - side) * cropX / 100;
      const centerY = side / 2 + (image.naturalHeight - side) * cropY / 100;
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PHOTO_CROP_UNAVAILABLE");
      context.drawImage(image, centerX - side / 2, centerY - side / 2, side, side, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error("PHOTO_CROP_FAILED")), "image/jpeg", 0.9);
      });
      const body = new FormData();
      body.append("file", new File([blob], "student-photo.jpg", { type: "image/jpeg" }));
      await api(`/students/${student.id}/photo`, { method: "POST", body });
      toast(true, t("pf.photoSaved"));
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/students/${student.id}/photo`, { method: "DELETE" });
      toast(true, t("pf.photoRemoved"));
      onDone();
    } catch (e) {
      setErr(e);
      setBusy(false);
    }
  }
  const source = previewUrl || existingUrl;
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${t("pf.photo")} · ${student.fullNameEn}`}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("actions.cancel")}</button>
          {hasPhoto && !previewUrl && <button type="button" className="btn btn-ghost" disabled={busy} onClick={remove}>{t("pf.removePhoto")}</button>}
          <button type="button" className="btn btn-primary" disabled={busy || !file} onClick={save}>{t("pf.uploadPhoto")}</button>
        </>
      }
    >
      {err != null && <div className="alert alert-bad" role="alert">{errorMessage(err, t)}</div>}
      {fileError && <div className="alert alert-bad" role="alert">{fileError}</div>}
      <p className="muted">{t("pf.photoHint")}</p>
      <div style={{ display: "grid", justifyItems: "center", gap: 12, marginBottom: 16 }}>
        {source ? <img
          src={source}
          alt={student.fullNameEn}
          style={{ width: 144, height: 144, objectFit: "cover", objectPosition: `${cropX}% ${cropY}%`, transform: previewUrl ? `scale(${cropZoom})` : undefined, borderRadius: "50%", background: "var(--surface-2)" }}
        /> : <div aria-hidden style={{ width: 144, height: 144, borderRadius: "50%", background: "var(--surface-2)", display: "grid", placeItems: "center" }}>{t("pf.photo")}</div>}
      </div>
      <label htmlFor="student-photo-file">{t("pf.uploadPhoto")}</label>
      <input id="student-photo-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => {
        const selected = e.target.files?.[0] ?? null;
        if (selected && (selected.size > 2 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(selected.type))) {
          setFile(null);
          setFileError(t("pf.photoBad"));
          return;
        }
        setFileError(null);
        setFile(selected);
        setCropX(50);
        setCropY(50);
        setCropZoom(1);
      }} />
      {previewUrl && <>
        <label htmlFor="student-photo-crop-x">{t("pf.cropPositionX")}</label>
        <input id="student-photo-crop-x" type="range" min="0" max="100" value={cropX} onChange={(e) => setCropX(Number(e.target.value))} />
        <label htmlFor="student-photo-crop-y">{t("pf.cropPositionY")}</label>
        <input id="student-photo-crop-y" type="range" min="0" max="100" value={cropY} onChange={(e) => setCropY(Number(e.target.value))} />
        <label htmlFor="student-photo-crop-zoom">{t("pf.cropZoom")}</label>
        <input id="student-photo-crop-zoom" type="range" min="1" max="3" step="0.05" value={cropZoom} onChange={(e) => setCropZoom(Number(e.target.value))} />
      </>}
    </Dialog>
  );
}

function AddStudentDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const [cat, setCat] = useState<any>(null);
  const [f, setF] = useState({ fullNameEn: "", fullNameSi: "", dateOfBirth: "", branchId: "", gradeId: "", gName: "", gPhone: "", relation: "MOTHER", consent: false, approve: can(me, "students.approve") });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { api("/public/catalog").then((r) => { setCat(r.data); if (r.data.branches.length === 1) setF((x) => ({ ...x, branchId: r.data.branches[0].id })); }).catch((e) => setErr(errorMessage(e, t))); }, [t]);
  const set = (k: string) => (e: any) => setF((x) => ({ ...x, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  async function save() {
    setBusy(true); setErr("");
    try {
      const r = await api<any>("/students", { method: "POST", body: {
        branchId: f.branchId, fullNameEn: f.fullNameEn, fullNameSi: f.fullNameSi || undefined, dateOfBirth: f.dateOfBirth,
        gradeId: f.gradeId || undefined, guardian: { fullName: f.gName, phone: f.gPhone, relation: f.relation },
        consentDataProcessing: f.consent, classIds: [], courseIds: [],
      } });
      if (f.approve) {
        const a = await api<any>(`/students/${r.data.id}/approve`, { method: "POST" });
        toast(true, t("st.addedApproved", { no: a.data?.studentNo ?? a.data?.student?.studentNo ?? "" }));
      } else toast(true, t("st.added"));
      onDone();
    } catch (e) { setErr(errorMessage(e, t)); }
    setBusy(false);
  }
  const ok = f.fullNameEn.trim().length >= 2 && f.dateOfBirth && f.branchId && f.gName.trim().length >= 2 && f.gPhone.trim() && f.consent;
  return (
    <Dialog open onClose={onClose} title={t("st.addStudent")} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t("actions.cancel")}</button>
      <button type="button" className="btn btn-primary" disabled={busy || !ok} onClick={() => void save()}><UserPlus size={15} aria-hidden />{t("st.addStudent")}</button>
    </>}>
      <p className="muted" style={{ marginTop: 0 }}>{t("st.addStudentHint")}</p>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <div className="form-grid">
        <label>{t("st.fullNameEn")} *<input value={f.fullNameEn} onChange={set("fullNameEn")} required /></label>
        <label>{t("st.fullNameSi")}<input value={f.fullNameSi} onChange={set("fullNameSi")} /></label>
        <label>{t("st.dob")} *<input type="date" value={f.dateOfBirth} onChange={set("dateOfBirth")} max={new Date().toISOString().slice(0, 10)} required /></label>
        <label>{t("st.branch")} *<select value={f.branchId} onChange={set("branchId")} required><option value="">{t("st.choose")}</option>{cat?.branches.map((b: any) => <option key={b.id} value={b.id}>{l === "si" ? b.nameSi || b.name : b.name}</option>)}</select></label>
        <label>{t("st.grade")}<select value={f.gradeId} onChange={set("gradeId")}><option value="">{t("st.choose")}</option>{cat?.grades.map((g: any) => <option key={g.id} value={g.id}>{l === "si" ? g.nameSi || g.nameEn : g.nameEn}</option>)}</select></label>
        <label>{t("st.guardianName")} *<input value={f.gName} onChange={set("gName")} required /></label>
        <label>{t("st.guardianPhone")} *<input type="tel" inputMode="tel" placeholder="07X XXX XXXX" value={f.gPhone} onChange={set("gPhone")} required /></label>
        <label>{t("st.relation")}<select value={f.relation} onChange={set("relation")}>{["MOTHER", "FATHER", "GUARDIAN", "OTHER"].map((r) => <option key={r} value={r}>{t(`st.rel${r}`)}</option>)}</select></label>
      </div>
      <label style={{ display: "flex", gap: ".5rem", alignItems: "flex-start", marginTop: ".75rem" }}><input type="checkbox" checked={f.consent} onChange={set("consent")} />{t("st.consentData")}</label>
      {can(me, "students.approve") && <label style={{ display: "flex", gap: ".5rem", alignItems: "center", marginTop: ".5rem" }}><input type="checkbox" checked={f.approve} onChange={set("approve")} />{t("st.approveNow")}</label>}
    </Dialog>
  );
}

function RemoveStudentDialog({ student, onClose, onDone }: { student: any; onClose: () => void; onDone: () => void }) {
  const t = useT(); const toast = useToast();
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  async function go() {
    setBusy(true); setErr("");
    try { await api(`/students/${student.id}`, { method: "DELETE", body: { reason } }); toast(true, t("st.removed")); onDone(); }
    catch (e) { setErr(errorMessage(e, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={onClose} title={t("st.removeStudent")} footer={<>
      <button type="button" className="btn btn-ghost" onClick={onClose}>{t("actions.cancel")}</button>
      <button type="button" className="btn btn-danger" disabled={busy || reason.trim().length < 3} onClick={() => void go()}><Trash2 size={15} aria-hidden />{t("st.removeStudent")}</button>
    </>}>
      <p style={{ marginTop: 0 }}>{t("st.removeConfirm", { name: `${student.fullNameEn}${student.studentNo ? ` (${student.studentNo})` : ""}` })}</p>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      <label>{t("st.removeReason")} *<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
    </Dialog>
  );
}

const STUDENT_FIELDS = ["fullNameEn", "fullNameSi", "preferredName", "dateOfBirth", "school", "gradeId", "medium", "address", "phone", "email", "emergencyName", "emergencyPhone"];
/** These may not be empty; every other field can be cleared. */
const REQUIRED_FIELDS = ["fullNameEn", "dateOfBirth", "medium"];

/** Edit a student's details and open their parents for editing. Only changed fields are sent; a cleared one is sent as null. */
function EditStudentDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  // Class changes are saved at once, so closing without Save must still refresh the list.
  const [classesChanged, setClassesChanged] = useState(false);
  const [classesBusy, setClassesBusy] = useState(false);
  const close = () => { if (!classesBusy) (classesChanged ? onDone : onClose)(); };
  const t = useT(); const l = useLocale(); const me = useMe(); const toast = useToast();
  const [s, setS] = useState<any>(null); const [grades, setGrades] = useState<any[]>([]);
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [guardian, setGuardian] = useState<string | null>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    api<any>(`/students/${id}`).then((r) => {
      const d = r.data; setS(d);
      // Filled once: loading again after a parent was edited must not drop what was typed here.
      setF((old) => Object.keys(old).length ? old : Object.fromEntries(STUDENT_FIELDS.map((x) => [x, x === "dateOfBirth" ? (d.dateOfBirth ?? "").slice(0, 10) : x === "gradeId" ? d.grade?.id ?? "" : d[x] ?? ""])));
    }).catch((e) => setErr(errorMessage(e, t)));
    api<any>("/public/catalog").then((r) => setGrades(r.data.grades ?? [])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, k]);
  const set = (x: string) => (e: any) => setF((v) => ({ ...v, [x]: e.target.value }));
  async function save() {
    setBusy(true); setErr("");
    try {
      const orig = (x: string) => (x === "dateOfBirth" ? (s.dateOfBirth ?? "").slice(0, 10) : x === "gradeId" ? s.grade?.id ?? "" : s[x] ?? "");
      const body: Record<string, string | null> = {};
      for (const x of STUDENT_FIELDS) {
        const value = (f[x] ?? "").trim();
        if (value === orig(x) || (!value && REQUIRED_FIELDS.includes(x))) continue;
        body[x] = value || null;
      }
      if (Object.keys(body).length) { await api(`/students/${id}`, { method: "PATCH", body }); toast(true, t("dt.saved")); }
      onDone();
    } catch (e) { setErr(errorMessage(e, t)); }
    setBusy(false);
  }
  return (
    <Dialog open onClose={close} title={t("se.title")} footer={<>
      <button type="button" className="btn btn-ghost" onClick={close}>{t("actions.cancel")}</button>
      <button type="button" className="btn btn-primary" disabled={busy || classesBusy || !s || (f.fullNameEn ?? "").trim().length < 2 || !f.dateOfBirth} onClick={() => void save()}>{t("actions.save")}</button>
    </>}>
      {err && <div className="alert alert-bad" role="alert">{err}</div>}
      {!s ? !err && <p className="muted" aria-busy="true">{t("web.loading")}</p> : (<>
        <p className="muted" style={{ marginTop: 0 }}>{s.studentNo ? `${t("dashboard.studentId")}: ${s.studentNo} · ` : ""}{t("se.idNote")}</p>
        <StudentClasses student={s} canManage={can(me, "enrollments.manage")} onBusy={(b) => { setClassesBusy(b); setClassesChanged(true); }} />
        <h3 style={{ fontSize: "1rem", margin: "1rem 0 .25rem" }}>{t("sc.details")}</h3>
        <div className="form-grid">
          <label>{t("st.fullNameEn")} *<input value={f.fullNameEn} onChange={set("fullNameEn")} required maxLength={150} /></label>
          <label>{t("st.fullNameSi")}<input value={f.fullNameSi} onChange={set("fullNameSi")} maxLength={150} /></label>
          <label>{t("se.preferredName")}<input value={f.preferredName} onChange={set("preferredName")} maxLength={60} /></label>
          <label>{t("st.dob")} *<input type="date" value={f.dateOfBirth} onChange={set("dateOfBirth")} max={new Date().toISOString().slice(0, 10)} required /></label>
          <label>{t("st.grade")}<select value={f.gradeId} onChange={set("gradeId")}><option value="">{t("st.choose")}</option>{s.grade && !grades.some((g: any) => g.id === s.grade.id) && <option value={s.grade.id}>{l === "si" ? s.grade.nameSi || s.grade.nameEn : s.grade.nameEn}</option>}{grades.map((g: any) => <option key={g.id} value={g.id}>{l === "si" ? g.nameSi || g.nameEn : g.nameEn}</option>)}</select></label>
          <label>{t("se.medium")}<select value={f.medium} onChange={set("medium")}>{["SINHALA", "ENGLISH", "TAMIL"].map((m) => <option key={m} value={m}>{t(`se.m.${m}`)}</option>)}</select></label>
          <label>{t("se.school")}<input value={f.school} onChange={set("school")} maxLength={150} /></label>
          <label>{t("ui.p.phone")}<input type="tel" inputMode="tel" placeholder="07X XXX XXXX" value={f.phone} onChange={set("phone")} /></label>
          <label>{t("ui.p.email")}<input type="email" value={f.email} onChange={set("email")} /></label>
          <label>{t("se.emergencyName")}<input value={f.emergencyName} onChange={set("emergencyName")} maxLength={120} /></label>
          <label>{t("se.emergencyPhone")}<input type="tel" inputMode="tel" value={f.emergencyPhone} onChange={set("emergencyPhone")} /></label>
          <label style={{ gridColumn: "1 / -1" }}>{t("ge.address")}<textarea rows={2} value={f.address} onChange={set("address")} maxLength={300} /></label>
        </div>
        <h3 style={{ fontSize: "1rem", marginBottom: ".25rem" }}>{t("ui.n.parents")}</h3>
        {(s.guardians ?? []).length === 0 ? <p className="muted">—</p> : (
          <ul style={{ margin: 0, paddingInlineStart: "1.1rem" }}>
            {s.guardians.map((x: any) => (
              <li key={x.id} style={{ marginBottom: ".35rem" }}>
                {x.guardian.fullName} · {x.guardian.phone} · {t(`st.rel${x.relation}`)}{" "}
                {can(me, "guardians.manage") && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGuardian(x.guardian.id)}><Pencil size={13} aria-hidden />{t("ge.edit")}</button>}
              </li>))}
          </ul>)}
      </>)}
      {guardian && <GuardianEditDialog id={guardian} onClose={() => setGuardian(null)} onDone={() => { setGuardian(null); setK((x) => x + 1); }} />}
    </Dialog>
  );
}

function Students() {
  const t = useT();
  const l = useLocale();
  const me = useMe();
  const [consent, setConsent] = useState<any>(null);
  const [photo, setPhoto] = useState<any>(null);
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<any>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const nameOf = (x: any): string => (l === "si" ? x.nameSi || x.nameEn : x.nameEn);
  const classLabel = (e: any) =>
    `${nameOf(e.class)}${e.status === "WAITLISTED" ? ` (${t("st.classWaiting")})` : ""}`;
  // Two classes of one subject show the subject once.
  const subjectsOf = (s: any): string[] => [
    ...new Map<string, string>(
      (s.enrollments ?? []).map((e: any) => [e.class.subject.id, nameOf(e.class.subject)]),
    ).values(),
  ];
  const cols: Column<any>[] = [
    {
      key: "studentNo",
      header: t("dashboard.studentId"),
      cell: (s) => s.studentNo ?? "—",
      sortable: true,
    },
    {
      key: "name",
      header: t("web.fullNameEn"),
      cell: (s) => (l === "si" ? s.fullNameSi || s.fullNameEn : s.fullNameEn),
      sortable: true,
    },
    {
      key: "grade",
      header: t("web.grade"),
      cell: (s) =>
        s.grade ? (l === "si" ? s.grade.nameSi : s.grade.nameEn) : "—",
    },
    {
      key: "classes",
      header: t("st.joinedClasses"),
      cell: (s) =>
        s.enrollments?.length ? (
          <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {s.enrollments.map((e: any) => (
              <li key={e.class.id}>{classLabel(e)}</li>
            ))}
          </ul>
        ) : (
          "—"
        ),
      csv: (s) => (s.enrollments ?? []).map(classLabel).join("; "),
    },
    {
      key: "progress",
      header: t("st.courseProgress"),
      cell: (s) =>
        s.enrollments?.length ? (
          <div style={{ display: "grid", gap: ".5rem" }}>
            {s.enrollments.map((e: any) => (
              <div key={e.class.id}>
                {s.enrollments.length > 1 && <small style={{ display: "block" }}>{nameOf(e.class)}</small>}
                <CourseProgress enrollment={e} name={nameOf(e.class)} />
              </div>
            ))}
          </div>
        ) : (
          "—"
        ),
      csv: (s) => (s.enrollments ?? []).map((e: any) => `${nameOf(e.class)}: ${progressText(e, t)}`).join("; "),
    },
    {
      key: "subjects",
      header: t("st.joinedSubjects"),
      cell: (s) => subjectsOf(s).join(", ") || "—",
      csv: (s) => subjectsOf(s).join("; "),
    },
    {
      key: "status",
      header: t("dt.status"),
      cell: (s) => (
        <span className={`chip ${TONE[s.status] ?? ""}`}>
          {t(`ui.st.${s.status}`)}
        </span>
      ),
      csv: (s) => s.status,
      sortable: true,
    },
    {
      key: "created",
      header: t("dt.createdOn"),
      cell: (s) =>
        new Date(s.createdAt).toLocaleDateString(
          l === "si" ? "si-LK" : "en-LK",
          { timeZone: "Asia/Colombo" },
        ),
      csv: (s) => s.createdAt?.slice(0, 10),
      sortable: true,
      hidden: true,
    },
  ];
  const columns = can(me, "students.manage")
    ? [
        ...cols,
        {
          key: "_a",
          header: t("dt.actions"),
          align: "end" as const,
          cell: (s: any) => (
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="icon-btn" title={t("se.title")} aria-label={`${t("se.title")} ${s.fullNameEn}`} onClick={() => setEditing(s.id)}>
                <Pencil size={15} />
              </button>
              <button type="button" className="icon-btn" title={t("pf.photo")} aria-label={t("pf.photo")} onClick={() => setPhoto(s)}>
                <Image size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title={t("st.consentTitle")}
                aria-label={t("st.consentTitle")}
                onClick={() => setConsent(s)}
              >
                <ShieldCheck size={15} />
              </button>
              <button type="button" className="icon-btn" title={t("st.removeStudent")} aria-label={`${t("st.removeStudent")} ${s.fullNameEn}`} onClick={() => setRemoving(s)} style={{ color: "var(--bad, #b42318)" }}>
                <Trash2 size={15} />
              </button>
            </div>
          ),
        },
      ]
    : cols;
  return (
    <>
      <DataTable
        id="students"
        title={t("web.studentsAdmin")}
        path="/students"
        reloadKey={reload}
        columns={columns}
        toolbar={can(me, "students.manage") ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><UserPlus size={15} aria-hidden />{t("st.addStudent")}</button> : undefined}
        filters={[
          {
            key: "status",
            label: t("dt.status"),
            options: STATUSES.map((s) => [s, t(`ui.st.${s}`)]),
          },
        ]}
      />
      {editing && <EditStudentDialog id={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); setReload((x) => x + 1); }} />}
      {adding && <AddStudentDialog onClose={() => setAdding(false)} onDone={() => { setAdding(false); setReload((x) => x + 1); }} />}
      {removing && <RemoveStudentDialog student={removing} onClose={() => setRemoving(null)} onDone={() => { setRemoving(null); setReload((x) => x + 1); }} />}
      {consent && (
        <ConsentDialog
          student={consent}
          onClose={() => setConsent(null)}
          onDone={() => {
            setConsent(null);
            setReload((x) => x + 1);
          }}
        />
      )}
      {photo && (
        <StudentPhotoDialog
          student={photo}
          onClose={() => setPhoto(null)}
          onDone={() => {
            setPhoto(null);
            setReload((x) => x + 1);
          }}
        />
      )}
    </>
  );
}
export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t("web.studentsAdmin")}>
      <Students />
    </PortalShell>
  );
}
