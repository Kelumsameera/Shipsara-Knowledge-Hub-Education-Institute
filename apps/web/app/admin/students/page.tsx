"use client";
import { useEffect, useState } from "react";
import { Image, ShieldCheck } from "lucide-react";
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

function Students() {
  const t = useT();
  const l = useLocale();
  const me = useMe();
  const [consent, setConsent] = useState<any>(null);
  const [photo, setPhoto] = useState<any>(null);
  const [reload, setReload] = useState(0);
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
        filters={[
          {
            key: "status",
            label: t("dt.status"),
            options: STATUSES.map((s) => [s, t(`ui.st.${s}`)]),
          },
        ]}
      />
      ;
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
