"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus, Printer, Redo2, Save, Send, Trash2, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { PortalShell, useMe, can } from "@/components/Portal";
import { ArtworkImage } from "@/components/ArtworkImage";
import { api, errorMessage, fetchPrivateBlob, resolvePrivateImageMap } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n";
import { Dialog, Input, Select, useToast } from "@/components/Ui";
import { CARD_FIELDS, SENSITIVE_CARD_FIELDS, hiddenCardFields, resolveCardField } from "@skh/config/src/cardFields";

type Element = {
  id: string;
  kind: "text" | "rectangle" | "line" | "qr" | "photo" | "image" | "logo" | "signature" | "seal" | "barcode" | "circle";
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  binding?: string;
  color?: string;
  background?: string;
  fontSize?: number;
  fontWeight?: number;
  borderWidth?: number;
  opacity?: number;
  rotation?: number;
  locked?: boolean;
  textAlign?: "left" | "center" | "right";
  fontFamily?: string;
  assetId?: string;
  assetUrl?: string;
  objectFit?: "cover" | "contain";
};
type Side = "front" | "back";
type ElementHistory = Record<Side, Element[][]>;

type Template = {
  id: string;
  name: string;
  documentType: string;
  language: "en" | "si";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  isDefault: boolean;
  widthMm: number;
  heightMm: number;
  orientation: "portrait" | "landscape";
  definition: { elements: Element[]; backElements?: Element[]; background?: string; hiddenFields?: string[] };
  versions: { id: string; version: number; publishedAt: string }[];
};
type Asset = { id: string; name: string; mimeType: string; size: number; url: string };

const TYPES = [
  "STUDENT_ID", "TEACHER_ID", "STAFF_ID", "CERTIFICATE", "INVOICE", "RECEIPT",
  "EXAM_REPORT", "PROGRESS_REPORT", "ADMISSION_LETTER", "REGISTRATION_FORM",
  "ADMISSION_CARD", "ATTENDANCE_REPORT", "TIMETABLE", "TEACHER_PAYMENT", "CUSTOM",
];

function uid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);
}

function escapeHtml(value: unknown) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

function bounded(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function cssColor(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
}

function resolveBinding(binding: string | undefined, student: any, locale: string, hidden: readonly string[] = []) {
  if (!binding || !student) return null;
  // Real student data (from the ID card preview endpoint): one shared resolver, never sample text.
  if (student.cardData) { const v = resolveCardField(binding, student.cardData, locale, hidden); if (v !== null) return v; }
  switch (binding) {
    case "student.fullName": return locale === "si" ? student.fullNameSi || student.fullNameEn : student.fullNameEn;
    case "student.preferredName": return student.preferredName || (locale === "si" ? student.fullNameSi || student.fullNameEn : student.fullNameEn);
    case "student.studentId": return student.studentNo;
    case "student.grade": return locale === "si" ? student.grade?.nameSi || student.grade?.nameEn || "" : student.grade?.nameEn || "";
    case "student.branch": return locale === "si" ? student.branch?.nameSi || student.branch?.name || "" : student.branch?.name || "";
    case "student.gradeBranch": return [locale === "si" ? student.grade?.nameSi || student.grade?.nameEn : student.grade?.nameEn, locale === "si" ? student.branch?.nameSi || student.branch?.name : student.branch?.name].filter(Boolean).join("\n");
    case "student.academicYear": return student.academicYear || "";
    case "student.photo": return student.photoUrl || "";
    case "student.attendanceQr": return "";
    case "institute.name": return student.institute?.name || "SIPSARA KNOWLEDGE HUB";
    case "institute.nameSi": return student.institute?.nameSi || "SIPSARA KNOWLEDGE HUB";
    case "institute.tagline": return student.institute?.tagline || "";
    case "institute.phone": return student.institute?.phone || "";
    case "institute.address": return student.institute?.address || "";
    case "document.issueDate": return student.document?.issueDate || "";
    case "document.expiryDate": return student.document?.expiryDate || "";
    default: return null;
  }
}

function CreateTemplate({ onClose, onCreated, defaultType }: { onClose: () => void; onCreated: (template: Template) => void; defaultType?: string }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const fd = new FormData(e.currentTarget);
    const size = String(fd.get("size"));
    const sizes: Record<string, [number, number]> = {
      A4: [210, 297], A5: [148, 210], A6: [105, 148], LETTER: [216, 279],
      CR80_H: [85.6, 53.98], CR80_V: [53.98, 85.6],
    };
    const [widthMm, heightMm] = sizes[size] ?? sizes.A4;
    const documentType = String(fd.get("documentType"));
    const isStudentId = documentType === "STUDENT_ID";
    const landscape = widthMm >= heightMm;
    const elements: Element[] = isStudentId ? landscape ? [
      { id: uid(), kind: "logo", x: 4, y: 3, w: 20, h: 7, text: "SIPSARA", binding: "institute.name", fontSize: 9, fontWeight: 800, color: "#310D70" },
      { id: uid(), kind: "photo", x: 4, y: 13, w: 16, h: 24, text: "Student photo", binding: "student.photo", background: "#F5F0FF", borderWidth: 1 },
      { id: uid(), kind: "text", x: 23, y: 14, w: 37, h: 8, text: "", binding: "student.fullName", fontSize: 12, fontWeight: 700, color: "#211831" },
      { id: uid(), kind: "text", x: 23, y: 24, w: 37, h: 5, text: "", binding: "student.studentId", fontSize: 8, fontWeight: 700, color: "#5c536a" },
      { id: uid(), kind: "text", x: 23, y: 31, w: 37, h: 8, text: "", binding: "student.gradeBranch", fontSize: 7, fontWeight: 500, color: "#5c536a" },
      { id: uid(), kind: "qr", x: 64, y: 16, w: 18, h: 18, binding: "student.attendanceQr", background: "#FFFFFF", borderWidth: 0 },
    ] : [
      { id: uid(), kind: "logo", x: 5, y: 3, w: 44, h: 7, text: "SIPSARA KNOWLEDGE HUB", binding: "institute.name", fontSize: 9, fontWeight: 800, color: "#310D70" },
      { id: uid(), kind: "photo", x: 19, y: 13, w: 16, h: 20, text: "Student photo", binding: "student.photo", background: "#F5F0FF", borderWidth: 1 },
      { id: uid(), kind: "text", x: 4, y: 36, w: 46, h: 7, text: "", binding: "student.fullName", fontSize: 11, fontWeight: 700, color: "#211831" },
      { id: uid(), kind: "text", x: 4, y: 45, w: 46, h: 5, text: "", binding: "student.studentId", fontSize: 8, fontWeight: 700, color: "#5c536a" },
      { id: uid(), kind: "text", x: 4, y: 52, w: 46, h: 8, text: "", binding: "student.gradeBranch", fontSize: 7, fontWeight: 500, color: "#5c536a" },
      { id: uid(), kind: "qr", x: 19, y: 64, w: 18, h: 18, binding: "student.attendanceQr", background: "#FFFFFF", borderWidth: 0 },
    ] : [
      { id: uid(), kind: "text", x: 24, y: 24, w: Math.max(12, widthMm - 48), h: 28, text: "SIPSARA KNOWLEDGE HUB", fontSize: 18, fontWeight: 800, color: "#310D70" },
    ];
    const backElements: Element[] = isStudentId ? [
      { id: uid(), kind: "text", x: 5, y: 5, w: Math.max(12, widthMm - 10), h: 8, text: "STUDENT ID CARD", fontSize: 10, fontWeight: 800, color: "#310D70" },
      { id: uid(), kind: "text", x: 5, y: 17, w: Math.max(12, widthMm - 10), h: 15, text: "Please return this card to Sipsara Knowledge Hub if found.", fontSize: 8, fontWeight: 500, color: "#211831" },
      { id: uid(), kind: "text", x: 5, y: Math.max(25, heightMm - 13), w: Math.max(12, widthMm - 10), h: 8, text: "", binding: "institute.name", fontSize: 7, fontWeight: 700, color: "#5c536a" },
    ] : [];
    try {
      const r = await api<Template>("/admin/documents/templates", {
        method: "POST",
        body: {
          name: String(fd.get("name")),
          documentType,
          language: String(fd.get("language")),
          widthMm,
          heightMm,
          orientation: size.includes("H") ? "landscape" : "portrait",
          isDefault: isStudentId,
          definition: { elements, backElements },
        },
      });
      toast(true, "Template created");
      onCreated(r.data);
    } catch (ex) {
      setErr(errorMessage(ex, t));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Create document template" footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" form="document-template" className="btn btn-primary" disabled={busy}>{busy ? "Creating…" : "Create"}</button></>}>
      {err && <div className="alert alert-bad">{err}</div>}
      <form id="document-template" onSubmit={submit}>
        <Input name="name" label="Template name" required minLength={2} />
        <Select name="documentType" label="Document type" defaultValue={defaultType ?? "STUDENT_ID"} options={TYPES.map((x) => [x, x.replaceAll("_", " ")])} />
        <Select name="language" label="Language" options={[["en", "English"], ["si", "සිංහල"]]} />
        <Select name="size" label="Page size" defaultValue={defaultType === "STUDENT_ID" ? "CR80_H" : "A4"} options={[["A4", "A4 portrait"], ["A5", "A5 portrait"], ["A6", "A6 portrait"], ["LETTER", "US Letter"], ["CR80_H", "CR80 horizontal ID"], ["CR80_V", "CR80 vertical ID"]]} />
      </form>
    </Dialog>
  );
}

export default function DocumentsPage() {
  const t = useT();
  const [title, setTitle] = useState(t("ui.n.documents"));
  return (
    <PortalShell title={title} subtitle="Create, edit, publish and preview central document templates.">
      <DocumentsStudio onTitleChange={setTitle} />
    </PortalShell>
  );
}

function DocumentsStudio({ onTitleChange }: { onTitleChange: (title: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const me = useMe();
  const toast = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const assetInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadMode, setUploadMode] = useState<"asset" | "student">("asset");
  const [previewReload, setPreviewReload] = useState(0);
  const [template, setTemplate] = useState<Template | null>(null);
  const [elements, setElements] = useState<Element[]>([]);
  const [frontElements, setFrontElements] = useState<Element[]>([]);
  const [backElements, setBackElements] = useState<Element[]>([]);
  const [activeSide, setActiveSide] = useState<"front" | "back">("front");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null);
  const [previewStudent, setPreviewStudent] = useState<any>(null);
  const [previewQr, setPreviewQr] = useState("");
  const [zoom, setZoom] = useState(0.7);
  const [create, setCreate] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [requestedType, setRequestedType] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<ElementHistory>({ front: [], back: [] });
  const [future, setFuture] = useState<ElementHistory>({ front: [], back: [] });
  const [snapToGrid, setSnapToGrid] = useState(true);
  const clipboardRef = useRef<Element | null>(null);
  const elementsRef = useRef<Element[]>([]);
  const frontElementsRef = useRef<Element[]>([]);
  const backElementsRef = useRef<Element[]>([]);
  const activeSideRef = useRef<Side>("front");
  const editRevisionRef = useRef(0);
  const templateSessionRef = useRef(0);
  const drag = useRef<{
    id: string;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    startElements: Element[];
    startElement: Element;
  } | null>(null);

  elementsRef.current = elements;
  frontElementsRef.current = frontElements;
  backElementsRef.current = backElements;
  activeSideRef.current = activeSide;

  const selected = useMemo(() => elements.find((e) => e.id === selectedId) ?? null, [elements, selectedId]);
  const studentPhotoUrl = previewStudent?.photoUrl
    ? `${previewStudent.photoUrl}${previewStudent.photoUrl.includes("?") ? "&" : "?"}v=${previewReload}`
    : null;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const type = params.get("type");
    if (type && TYPES.includes(type)) setRequestedType(type);
    const studentId = params.get("studentId");
    if (studentId && /^[0-9a-f-]{36}$/i.test(studentId)) setPreviewStudentId(studentId);
    if (params.get("returnTo") === "/admin/id-cards") setReturnTo("/admin/id-cards");
  }, []);

  useEffect(() => {
    let active = true;
    async function loadStudentPreview() {
      if (!previewStudentId) return;
      try {
        const result = await api<any>(`/admin/id-cards/${previewStudentId}/preview`, { method: "POST" });
        const QRCode = (await import("qrcode")).default;
        const qr = await QRCode.toDataURL(result.data.qr, { width: 240, margin: 1, color: { dark: "#310D70", light: "#FFFFFF" } });
        if (active) {
          setPreviewStudent(result.data);
          setPreviewQr(qr);
        }
      } catch (ex) {
        if (active) setErr(errorMessage(ex, t));
      }
    }
    void loadStudentPreview();
    return () => { active = false; };
  }, [previewStudentId, previewReload, t]);

  async function load() {
    setErr(null);
    try {
      const r = await api<Template[]>("/admin/documents/templates?pageSize=100");
      setTemplates(r.data);
    } catch (ex) { setErr(errorMessage(ex, t)); }
    finally { setLoaded(true); }
  }
  async function loadAssets() {
    try { const r = await api<Asset[]>('/admin/documents/assets'); setAssets(r.data); } catch (ex) { setErr(errorMessage(ex, t)); }
  }
  // Load once on mount; refs keep the latest functions without re-running the effect.
  const loadRef = useRef(load); loadRef.current = load;
  const loadAssetsRef = useRef(loadAssets); loadAssetsRef.current = loadAssets;
  useEffect(() => { void loadRef.current(); }, []);
  useEffect(() => { void loadAssetsRef.current(); }, []);

  async function uploadAsset(file: File) {
    if (uploadMode === "student" && previewStudentId) {
      const form = new FormData(); form.append('file', file);
      try { await api(`/students/${previewStudentId}/photo`, { method: 'POST', body: form }); setPreviewReload((x) => x + 1); toast(true, 'Student photo updated'); }
      catch (ex) { setErr(errorMessage(ex, t)); }
      return;
    }
    const form = new FormData(); form.append('file', file);
    try { await api<Asset>('/admin/documents/assets', { method: 'POST', body: form }); await loadAssets(); toast(true, 'Image uploaded'); }
    catch (ex) { setErr(errorMessage(ex, t)); }
  }

  function addAsset(asset: Asset) {
    if (!template) return;
    const pageWidth = template.widthMm, pageHeight = template.heightMm;
    snapshot([...elementsRef.current, { id: uid(), kind: 'image', x: 8, y: 8, w: Math.min(35, pageWidth - 16), h: Math.min(35, pageHeight - 16), text: asset.name, assetId: asset.id, assetUrl: asset.url, objectFit: 'contain', background: '#F5F0FF', borderWidth: 1 }]);
  }

  function openTemplate(row: Template) {
    templateSessionRef.current += 1;
    editRevisionRef.current = 0;
    setTemplate(row);
    const els = (row.definition?.elements ?? []).map((e) => ({ ...e }));
    const back = (row.definition?.backElements ?? []).map((e) => ({ ...e }));
    setFrontElements(els);
    setBackElements(back);
    setActiveSide("front");
    frontElementsRef.current = els;
    backElementsRef.current = back;
    elementsRef.current = els;
    activeSideRef.current = "front";
    setElements(els);
    setSelectedId(els[0]?.id ?? null);
    setHistory({ front: [], back: [] });
    setFuture({ front: [], back: [] });
    setDirty(false);
    editRevisionRef.current = 0;
    setZoom(row.documentType === "STUDENT_ID" ? 1.3 : .7);
  }

  useEffect(() => {
    if (!loaded || !requestedType || template) return;
    const available = templates.filter((row) => row.documentType === requestedType && row.status !== "ARCHIVED");
    const official = requestedType === "STUDENT_ID"
      ? available.find((row) => row.name === "Sipsara Branded Student ID - Horizontal")
      : undefined;
    const match = available.find((row) => row.isDefault) ?? official ?? available[0];
    if (match) openTemplate(match);
    else setCreate(true);
  }, [loaded, requestedType, templates, template]);

  function setActiveElements(next: Element[], recordHistory = false) {
    const side = activeSideRef.current;
    const previous = elementsRef.current;
    if (recordHistory) {
      setHistory((current) => ({ ...current, [side]: [...current[side].slice(-30), previous] }));
      setFuture((current) => ({ ...current, [side]: [] }));
    }
    elementsRef.current = next;
    setElements(next);
    if (side === "front") {
      frontElementsRef.current = next;
      setFrontElements(next);
    } else {
      backElementsRef.current = next;
      setBackElements(next);
    }
    editRevisionRef.current += 1;
    setDirty(true);
  }

  function snapshot(next: Element[]) {
    setActiveElements(next, true);
  }

  function markTemplateDirty() {
    editRevisionRef.current += 1;
    setDirty(true);
  }

  function switchSide(next: "front" | "back") {
    if (next === activeSide) return;
    activeSideRef.current = next;
    setActiveSide(next);
    const nextElements = next === "front" ? frontElementsRef.current : backElementsRef.current;
    elementsRef.current = nextElements;
    setElements(nextElements);
    setSelectedId(nextElements[0]?.id ?? null);
  }
  function undo() {
    const side = activeSideRef.current;
    const stack = history[side];
    if (!stack.length) return;
    const prior = stack[stack.length - 1];
    setHistory((current) => ({ ...current, [side]: current[side].slice(0, -1) }));
    setFuture((current) => ({ ...current, [side]: [elementsRef.current, ...current[side]] }));
    setActiveElements(prior);
  }
  function redo() {
    const side = activeSideRef.current;
    const stack = future[side];
    if (!stack.length) return;
    const next = stack[0];
    setHistory((current) => ({ ...current, [side]: [...current[side], elementsRef.current] }));
    setFuture((current) => ({ ...current, [side]: current[side].slice(1) }));
    setActiveElements(next);
  }

  function add(kind: Element["kind"]) {
    const pageWidth = template?.widthMm ?? 210;
    const pageHeight = template?.heightMm ?? 297;
    const x = pageWidth * .1;
    const y = pageHeight * .1;
    const el: Element = kind === "rectangle" || kind === "circle"
      ? { id: uid(), kind, x, y, w: pageWidth * .35, h: pageHeight * .2, background: "#F5F0FF", borderWidth: 1, color: "#512DA8" }
      : kind === "line"
        ? { id: uid(), kind, x, y, w: pageWidth * .7, h: 1, background: "#512DA8", borderWidth: 0 }
        : kind === "qr"
          ? { id: uid(), kind, x: pageWidth * .7, y, w: Math.min(20, pageWidth * .22), h: Math.min(20, pageWidth * .22), binding: "student.attendanceQr", background: "#FFFFFF" }
          : kind === "photo" || kind === "logo" || kind === "signature" || kind === "seal" || kind === "barcode"
            ? { id: uid(), kind, x, y, w: Math.min(24, pageWidth * .3), h: Math.min(24, pageHeight * .3), text: kind === "photo" ? "Student photo" : kind === "logo" ? "Institute logo" : kind === "signature" ? "Signature" : kind === "seal" ? "Institute seal" : "Barcode", binding: kind === "photo" ? "student.photo" : kind === "logo" ? "institute.name" : undefined, background: "#F5F0FF", borderWidth: 1 }
            : { id: uid(), kind: "text", x, y, w: pageWidth * .7, h: 10, text: "Text", fontSize: 12, fontWeight: 500, color: "#211831" };
    snapshot([...elements, el]);
    setSelectedId(el.id);
  }

  function updateSelected(patch: Partial<Element>) {
    if (!selected || (selected.locked && !("locked" in patch))) return;
    snapshot(elementsRef.current.map((e) => e.id === selected.id ? { ...e, ...patch } : e));
  }
  function duplicate() {
    if (!selected || selected.locked) return;
    const copy = { ...selected, id: uid(), x: selected.x + 8, y: selected.y + 8 };
    snapshot([...elements, copy]);
    setSelectedId(copy.id);
  }
  function removeSelected() {
    if (!selected || selected.locked) return;
    snapshot(elementsRef.current.filter((e) => e.id !== selected.id));
    setSelectedId(null);
  }
  function copySelected() { if (selected) clipboardRef.current = { ...selected }; }
  function pasteSelected() {
    const source = clipboardRef.current;
    if (!source) return;
    const copy = { ...source, id: uid(), x: source.x + 8, y: source.y + 8 };
    snapshot([...elementsRef.current, copy]);
    setSelectedId(copy.id);
  }
  function fitToPage() {
    if (!template) return;
    const available = studentIdDesigner ? 520 : 620;
    const pxPerMm = 3.779527559;
    setZoom(Math.max(.4, Math.min(1.5, Math.min(available / (template.widthMm * pxPerMm), available / (template.heightMm * pxPerMm)))));
  }

  function beginDrag(e: React.PointerEvent<HTMLElement>, el: Element, mode: "move" | "resize" = "move") {
    if (el.locked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: el.id,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startElements: elementsRef.current.map((item) => ({ ...item })),
      startElement: { ...el },
    };
  }
  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const d = drag.current;
    const mmPerPx = 1 / (3.779527559 * zoom);
    const deltaX = (e.clientX - d.startX) * mmPerPx;
    const deltaY = (e.clientY - d.startY) * mmPerPx;
    const pageWidth = template?.widthMm ?? 210;
    const pageHeight = template?.heightMm ?? 297;
    const roundToGrid = (value: number) => snapToGrid ? Math.round(value) : value;
    const changed = d.mode === "move"
      ? { ...d.startElement, x: roundToGrid(Math.max(0, d.startElement.x + deltaX)), y: roundToGrid(Math.max(0, d.startElement.y + deltaY)) }
      : { ...d.startElement, w: roundToGrid(Math.max(2, d.startElement.w + deltaX)), h: roundToGrid(Math.max(2, d.startElement.h + deltaY)) };
    if (d.mode === "move") {
      changed.x = Math.min(pageWidth - changed.w, changed.x);
      changed.y = Math.min(pageHeight - changed.h, changed.y);
    } else {
      changed.w = Math.min(pageWidth - changed.x, changed.w);
      changed.h = Math.min(pageHeight - changed.y, changed.h);
    }
    setActiveElements(elementsRef.current.map((el) => el.id === d.id ? changed : el));
  }
  function endDrag() {
    const currentDrag = drag.current;
    if (!currentDrag) return;
    const changed = elementsRef.current.some((el) => {
      const start = currentDrag.startElements.find((item) => item.id === el.id);
      return start && (el.x !== start.x || el.y !== start.y || el.w !== start.w || el.h !== start.h);
    });
    if (changed) {
      const side = activeSideRef.current;
      setHistory((current) => ({ ...current, [side]: [...current[side].slice(-30), currentDrag.startElements] }));
      setFuture((current) => ({ ...current, [side]: [] }));
    }
    drag.current = null;
  }

  function moveLayer(direction: -1 | 1) {
    if (!selected) return;
    const current = elementsRef.current;
    const index = current.findIndex((el) => el.id === selected.id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return;
    const next = [...current];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    snapshot(next);
  }

  function alignSelected(alignment: "left" | "center" | "right" | "top" | "middle" | "bottom") {
    if (!selected || !template) return;
    const patch: Partial<Element> = alignment === "left" ? { x: 0 }
      : alignment === "center" ? { x: (template.widthMm - selected.w) / 2 }
      : alignment === "right" ? { x: template.widthMm - selected.w }
      : alignment === "top" ? { y: 0 }
      : alignment === "middle" ? { y: (template.heightMm - selected.h) / 2 }
      : { y: template.heightMm - selected.h };
    updateSelected(patch);
  }
  async function save(): Promise<boolean> {
    if (!template) return false;
    const revision = editRevisionRef.current;
    const session = templateSessionRef.current;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<Template>(`/admin/documents/templates/${template.id}`, {
        method: "PATCH",
        body: {
          widthMm: template.widthMm,
          heightMm: template.heightMm,
          orientation: template.orientation,
          definition: { elements: frontElementsRef.current, backElements: backElementsRef.current, background: template.definition.background, hiddenFields: template.definition.hiddenFields },
        },
      });
      if (session !== templateSessionRef.current) return false;
      setTemplate((current) => current?.id === r.data.id ? { ...current, status: r.data.status } : current);
      const current = revision === editRevisionRef.current;
      if (current) {
        setDirty(false);
        toast(true, "Draft saved");
      }
      await load();
      return current;
    } catch (ex) {
      setErr(errorMessage(ex, t));
      return false;
    } finally { setBusy(false); }
  }
  async function publish() {
    if (!template) return;
    setBusy(true);
    try {
      const saved = await save();
      if (!saved) return;
      await api(`/admin/documents/templates/${template.id}/publish`, { method: "POST", body: { changeNote: "Published from Document Designer" } });
      toast(true, "Template published");
      await load();
    } catch (ex) { setErr(errorMessage(ex, t)); }
    finally { setBusy(false); }
  }
  async function duplicateTemplate() {
    if (!template) return;
    try {
      const r = await api<Template>(`/admin/documents/templates/${template.id}/duplicate`, { method: "POST" });
      toast(true, "Template duplicated");
      await load();
      openTemplate(r.data);
    } catch (ex) { setErr(errorMessage(ex, t)); }
  }

  function setCardOrientation(orientation: "portrait" | "landscape") {
    if (!template || template.orientation === orientation) return;
    const oldWidth = template.widthMm;
    const oldHeight = template.heightMm;
    const rotate = (items: Element[]) => items.map((el) => ({
      ...el,
      x: Math.max(0, oldHeight - el.y - el.h),
      y: el.x,
      w: el.h,
      h: el.w,
    }));
    const front = rotate(frontElementsRef.current);
    const back = rotate(backElementsRef.current);
    frontElementsRef.current = front;
    backElementsRef.current = back;
    elementsRef.current = activeSideRef.current === "front" ? front : back;
    setFrontElements(front);
    setBackElements(back);
    setElements(activeSide === "front" ? front : back);
    setTemplate({
      ...template,
      widthMm: oldHeight,
      heightMm: oldWidth,
      orientation,
      definition: { ...template.definition, elements: front, backElements: back },
    });
    setHistory({ front: [], back: [] });
    setFuture({ front: [], back: [] });
    editRevisionRef.current += 1;
    setDirty(true);
  }

  async function printCanvas() {
    if (!template) return;
    const w = window.open("", "_blank");
    if (!w) return;
    const resolvedImages = await resolvePrivateImageMap([
      studentPhotoUrl,
      ...elements.map((e) => e.assetUrl),
    ]);
    const contents = elements.map((e) => {
        const x = bounded(e.x, 0, 0, template.widthMm);
        const y = bounded(e.y, 0, 0, template.heightMm);
        const width = bounded(e.w, 10, 0, template.widthMm - x);
        const height = bounded(e.h, 10, 0, template.heightMm - y);
        const fontFamily = ["Arial, sans-serif", "Georgia, serif", "sans-serif", "serif"].includes(e.fontFamily ?? "") ? e.fontFamily : "Arial, sans-serif";
        const textAlign = ["left", "center", "right"].includes(e.textAlign ?? "") ? e.textAlign : "left";
        const style = `left:${x}mm;top:${y}mm;width:${width}mm;height:${height}mm;color:${cssColor(e.color, "#211831")};background:${cssColor(e.background, "transparent")};font-size:${bounded(e.fontSize, 12, 5, 120)}px;font-weight:${bounded(e.fontWeight, 500, 100, 900)};font-family:${fontFamily};text-align:${textAlign};border:${bounded(e.borderWidth, 0, 0, 12)}px solid ${cssColor(e.color, "#512DA8")};opacity:${bounded(e.opacity, 1, 0, 1)};transform:rotate(${bounded(e.rotation, 0, -360, 360)}deg)`;
      if (e.kind === "qr" && previewQr) return `<img class="e" style="${style}" src="${previewQr}" alt="Secure QR">`;
        if ((e.kind === "image" || e.kind === "photo" || e.kind === "logo") && e.assetUrl) {
          const assetSrc = resolvedImages.get(e.assetUrl);
          if (!assetSrc) return `<span class="e artwork-unavailable" style="${style};display:grid">${escapeHtml(t("ui.n.idCardsArtworkMissingLabel"))}</span>`;
          return `<img class="e photo" style="${style};object-fit:${e.objectFit ?? "contain"}" src="${escapeHtml(assetSrc)}" alt="Uploaded artwork" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span class="e artwork-unavailable" style="${style};display:none">${escapeHtml(t("ui.n.idCardsArtworkMissingLabel"))}</span>`;
        }
        if (e.kind === "photo") {
          const photoSrc = studentPhotoUrl ? resolvedImages.get(studentPhotoUrl) : undefined;
          return `<div class="e photo" style="${style}"><span>Student photo</span>${photoSrc ? `<img src="${escapeHtml(photoSrc)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" onerror="this.remove()">` : ""}</div>`;
        }
      const content = resolveBinding(e.binding, previewStudent, locale, hiddenCardFields(template?.definition)) ?? e.text ?? (e.binding ? `{{${e.binding}}}` : "");
        return `<div class="e" style="${style}">${escapeHtml(content).replace(/\n/g, "<br>")}</div>`;
    }).join("");
      w.document.write(`<html><head><title>${escapeHtml(template.name)}</title><style>@page{size:${template.widthMm}mm ${template.heightMm}mm;margin:0}*{box-sizing:border-box}body{margin:0}.sheet{width:${template.widthMm}mm;height:${template.heightMm}mm;position:relative;background:${cssColor(template.definition.background, "#fff")}}.e{position:absolute;overflow:hidden}.photo{display:grid;place-items:center}.artwork-unavailable{place-items:center;padding:2mm;text-align:center;color:#6b4b00;background:#fff8e6;border:1px dashed #D4AF37;font-size:8pt}</style></head><body><div class="sheet">${contents}</div><script>window.onload=()=>Promise.all(Array.from(document.images).map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=r;i.onerror=r;}))).then(()=>window.print())</script></body></html>`);
    w.document.close();
  }
  async function downloadPdf() {
    if (!template || !previewStudentId) return;
    setErr(null);
    try {
      // A card PDF is a physical artifact: include front and back as separate pages.
      // The API still accepts front/back for callers that need a single side.
      const blob = await fetchPrivateBlob(`/api/v1/admin/documents/templates/${template.id}/students/${previewStudentId}/pdf?side=both`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${template.name.replace(/[^\w-]+/g, "-")}-both.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (ex) {
      setErr(errorMessage(ex, t));
    }
  }

  async function downloadPng() {
    if (!template) return;
    setErr(null);
    const width = Math.round(template.widthMm / 25.4 * 300);
    const height = Math.round(template.heightMm / 25.4 * 300);
    const resolvedImages = await resolvePrivateImageMap([
      studentPhotoUrl,
      ...elements.map((e) => e.assetUrl),
      elements.some((e) => e.kind === "logo" && !e.assetUrl) ? "/brand/logo.png" : null,
    ]);
    const body = elements.map((e) => {
      let content: string;
      if (e.kind === "qr" && previewQr) {
        content = `<img src="${previewQr}" style="width:100%;height:100%;object-fit:contain"/>`;
      } else if ((e.kind === "image" || e.kind === "photo" || e.kind === "logo") && e.assetUrl) {
        const assetSrc = resolvedImages.get(e.assetUrl);
        content = assetSrc
          ? `<img src="${escapeHtml(assetSrc)}" style="width:100%;height:100%;object-fit:${e.objectFit ?? "contain"}"/>`
          : `<div style="width:100%;height:100%;display:grid;place-items:center;background:#fff8e6;color:#6b4b00;font-size:10px">${escapeHtml(t("ui.n.idCardsArtworkMissingLabel"))}</div>`;
      } else if (e.kind === "photo") {
        const photoSrc = studentPhotoUrl ? resolvedImages.get(studentPhotoUrl) : undefined;
        content = photoSrc
          ? `<img src="${escapeHtml(photoSrc)}" style="width:100%;height:100%;object-fit:cover"/>`
          : escapeHtml(e.text || "Student photo");
      } else if (e.kind === "logo") {
        const logoSrc = resolvedImages.get("/brand/logo.png");
        content = logoSrc
          ? `<img src="${escapeHtml(logoSrc)}" style="width:100%;height:100%;object-fit:contain"/>`
          : escapeHtml(e.text || "SIPSARA KNOWLEDGE HUB");
      } else {
        content = String(resolveBinding(e.binding, previewStudent, locale, hiddenCardFields(template?.definition)) ?? e.text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]!)).replace(/\n/g, "<br/>");
      }
      return `<div style="position:absolute;left:${e.x / template.widthMm * 100}%;top:${e.y / template.heightMm * 100}%;width:${e.w / template.widthMm * 100}%;height:${e.h / template.heightMm * 100}%;overflow:hidden;color:${e.color ?? "#211831"};background:${e.background ?? "transparent"};font:${e.fontWeight ?? 500} ${e.fontSize ?? 12}px ${e.fontFamily ?? "Arial"};text-align:${e.textAlign ?? "left"};border:${e.borderWidth ?? 0}px solid ${e.color ?? "#512DA8"};opacity:${e.opacity ?? 1};transform:rotate(${e.rotation ?? 0}deg)">${content}</div>`;
    }).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:100%;height:100%;background:${template.definition.background ?? "#fff"};font-family:Arial,sans-serif">${body}</div></foreignObject></svg>`;
    const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error("PNG_RENDER_FAILED")); });
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    canvas.getContext("2d")?.drawImage(image, 0, 0, width, height);
    const link = document.createElement("a"); link.download = `${template.name.replace(/[^\w-]+/g, "-")}-${activeSide}.png`; link.href = canvas.toDataURL("image/png"); link.click();
  }

  useEffect(() => {
    if (!template || !dirty) return;
    const revision = editRevisionRef.current;
    const session = templateSessionRef.current;
    const templateId = template.id;
    const timer = window.setTimeout(() => {
      void api<Template>(`/admin/documents/templates/${templateId}`, { method: "PATCH", body: { widthMm: template.widthMm, heightMm: template.heightMm, orientation: template.orientation, definition: { elements: frontElementsRef.current, backElements: backElementsRef.current, background: template.definition.background, hiddenFields: template.definition.hiddenFields } } })
        .then((r) => {
          if (session !== templateSessionRef.current || revision !== editRevisionRef.current) return;
          setTemplate((current) => current?.id === r.data.id ? { ...current, status: r.data.status } : current);
          setDirty(false);
        })
        .catch((ex) => { if (session === templateSessionRef.current) setErr(errorMessage(ex, t)); });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [elements, frontElements, backElements, template, dirty, t]);

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && selected) { e.preventDefault(); duplicate(); }
      if (e.key === "Delete" && selected) removeSelected();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && selected) { e.preventDefault(); copySelected(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") { e.preventDefault(); pasteSelected(); }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });

  const scale = 3.779527559 * zoom;
  const canvasWidth = template ? template.widthMm * scale : 210 * scale;
  const canvasHeight = template ? template.heightMm * scale : 297 * scale;
  const studentIdDesigner = requestedType === "STUDENT_ID" || template?.documentType === "STUDENT_ID";
  const title = studentIdDesigner ? t("ui.n.studentIdDesigner") : t("ui.n.documents");

  useEffect(() => {
    onTitleChange(title);
  }, [onTitleChange, title]);

  return (
    <>
      {err && <div className="alert alert-bad">{err}</div>}
      <div className="row" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
        <div className="row">
          {returnTo && <button className="btn btn-ghost btn-sm" onClick={() => router.push(returnTo)}>Back to ID cards</button>}
          {studentIdDesigner && template && <><button className="btn btn-ghost btn-sm" onClick={() => void printCanvas()}><Printer size={15} />Preview / Print</button><button className="btn btn-ghost btn-sm" disabled={!previewStudentId} onClick={() => void downloadPdf()}>Download PDF</button><button className="btn btn-ghost btn-sm" onClick={() => void downloadPng()}>Download PNG</button></>}
          {studentIdDesigner && <button className="btn btn-ghost btn-sm" onClick={() => router.push("/admin/id-cards")}>{t("ui.n.bulkGenerate")}</button>}
          {can(me, "documents.template.create") && <button className="btn btn-primary btn-sm" onClick={() => setCreate(true)}><Plus size={15} />New template</button>}
          {template && can(me, "documents.template.edit") && <button className="btn btn-ghost btn-sm" onClick={duplicateTemplate}><Copy size={15} />Duplicate</button>}
          {template && !studentIdDesigner && <><button className="btn btn-ghost btn-sm" onClick={() => void printCanvas()}><Printer size={15} />Print preview</button><button className="btn btn-ghost btn-sm" onClick={() => void downloadPng()}>Download PNG</button></>}
        </div>
        {template && <div className="row">
          <button className="icon-btn" aria-label="Undo" disabled={!history[activeSide].length} onClick={undo}><Undo2 size={16} /></button>
          <button className="icon-btn" aria-label="Redo" disabled={!future[activeSide].length} onClick={redo}><Redo2 size={16} /></button>
          <button className="btn btn-ghost btn-sm" disabled={!selected} onClick={copySelected}>Copy</button>
          <button className="btn btn-ghost btn-sm" disabled={!clipboardRef.current} onClick={pasteSelected}>Paste</button>
          <button className="btn btn-ghost btn-sm" onClick={fitToPage}>Fit</button>
          {can(me, "documents.template.edit") && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={save}><Save size={15} />Save</button>}
          {can(me, "documents.template.publish") && <button className="btn btn-primary btn-sm" disabled={busy} onClick={publish}><Send size={15} />Publish</button>}
        </div>}
      </div>

      <div className="doc-studio" style={{ display: "grid", gridTemplateColumns: template ? studentIdDesigner ? "210px minmax(420px,1fr) 250px" : "180px 160px minmax(420px,1fr) 230px" : "220px 1fr", gap: "1rem", minHeight: 620 }}>
        <aside style={{ border: "1px solid var(--line)", borderRadius: "12px", background: "var(--white)", padding: ".75rem" }}>
          {studentIdDesigner ? <>
            <b style={{ display: "block", marginBottom: ".5rem" }}>{t("ui.n.designTools")}</b>
            <div className="stack">
              {([
                ["text", "textElement"], ["text", "dynamicField"], ["photo", "studentPhoto"], ["logo", "instituteLogo"],
                ["qr", "secureQrCode"], ["signature", "authorizedSignature"], ["seal", "instituteSeal"],
                ["rectangle", "shapeElement"], ["circle", "circleElement"], ["line", "lineElement"], ["barcode", "barcodeElement"],
              ] as [Element["kind"], string][]).map(([kind, labelKey]) => (
                <button key={`${kind}-${labelKey}`} className="btn btn-ghost btn-sm" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => add(kind)}>{t(`ui.n.${labelKey}`)}</button>
              ))}
            </div>
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "1rem 0" }} />
            <b style={{ display: "block", marginBottom: ".5rem" }}>Images & artwork</b>
            <input ref={assetInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadAsset(file); e.currentTarget.value = ""; }} />
            <div className="row" style={{ gap: 6 }}>
              <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => { setUploadMode("asset"); assetInputRef.current?.click(); }}>Upload artwork</button>
              {previewStudentId && <button className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={() => { setUploadMode("student"); assetInputRef.current?.click(); }}>Student photo</button>}
            </div>
            <div className="stack" style={{ marginTop: ".75rem", maxHeight: 220, overflow: "auto" }}>
              {assets.map((asset) => <button key={asset.id} type="button" onClick={() => addAsset(asset)} title="Add to canvas" style={{ display: "flex", gap: 8, alignItems: "center", width: "100%", padding: 6, border: "1px solid var(--line)", borderRadius: 8, background: "var(--white)", cursor: "pointer", textAlign: "left" }}><ArtworkImage src={asset.url} alt="" unavailableLabel="—" fit="contain" style={{ width: 38, height: 30, background: "#f5f0ff", flex: "none" }} /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 12 }}>{asset.name}</span></button>)}
              {!assets.length && <span className="muted" style={{ fontSize: 12 }}>Upload a PNG, JPG or WEBP artwork.</span>}
            </div>
            <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "1rem 0" }} />
            <b style={{ display: "block", marginBottom: ".5rem" }}>{t("ui.n.idCardTemplates")}</b>
            {templates.filter((row) => row.documentType === "STUDENT_ID").map((row) => (
              <button key={row.id} type="button" onClick={() => openTemplate(row)} style={{ width: "100%", textAlign: "left", border: template?.id === row.id ? "2px solid var(--purple)" : "1px solid var(--line)", borderRadius: 8, background: "var(--white)", padding: ".65rem", marginBottom: ".5rem", cursor: "pointer" }}>
                <b style={{ display: "block", fontSize: 13 }}>{row.name}</b>
                <span className="muted" style={{ fontSize: 11 }}>{row.status}</span>
              </button>
            ))}
          </> : <>
          <b style={{ display: "block", marginBottom: ".5rem" }}>Templates</b>
          {templates.map((row) => (
            <button key={row.id} type="button" onClick={() => openTemplate(row)} style={{ width: "100%", textAlign: "left", border: template?.id === row.id ? "2px solid var(--purple)" : "1px solid var(--line)", borderRadius: 8, background: "var(--white)", padding: ".65rem", marginBottom: ".5rem", cursor: "pointer" }}>
              <b style={{ display: "block", fontSize: 13 }}>{row.name}</b>
              <span className="muted" style={{ fontSize: 11 }}>{row.documentType} · {row.status}</span>
            </button>
          ))}
          {templates.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No templates yet.</p>}
          </>}
        </aside>

        {template ? <>
          {!studentIdDesigner && <aside style={{ border: "1px solid var(--line)", borderRadius: "12px", background: "var(--white)", padding: ".75rem" }}>
            <b>Elements</b>
            <div className="stack" style={{ marginTop: ".75rem" }}>
              {([
                ["text", "Text"],
                ["rectangle", "Rectangle"],
                ["line", "Line"],
                ["qr", "QR code"],
              ] as [Element["kind"], string][]).map(([kind, label]) => (
                <button key={kind} className="btn btn-ghost btn-sm" style={{ width: "100%" }} onClick={() => add(kind)}>{label}</button>
              ))}
            </div>
            </aside>}

          <main style={{ overflow: "auto", border: "1px solid var(--line)", borderRadius: "12px", background: "#e9e5ef", padding: "24px", minHeight: 620 }}>
            {studentIdDesigner && <div className="row" style={{ justifyContent: "center", marginBottom: 12 }}>
              <button className={`btn btn-sm ${activeSide === "front" ? "btn-primary" : "btn-ghost"}`} onClick={() => switchSide("front")}>{t("ui.n.idCardsFront")}</button>
              <button className={`btn btn-sm ${activeSide === "back" ? "btn-primary" : "btn-ghost"}`} onClick={() => switchSide("back")}>{t("ui.n.idCardsBack")}</button>
            </div>}
            <div className="row" style={{ position: "sticky", top: 0, zIndex: 5, marginBottom: 12 }}>
              <button className="icon-btn" onClick={() => setZoom((z) => Math.max(.4, z - .1))}><ZoomOut size={16} /></button>
              <span style={{ fontSize: 12 }}>{Math.round(zoom * 100)}%</span>
              <button className="icon-btn" onClick={() => setZoom((z) => Math.min(1.5, z + .1))}><ZoomIn size={16} /></button>
              <label className="row" style={{ gap: 5, fontSize: 12 }}>
                <input type="checkbox" checked={snapToGrid} onChange={(e) => setSnapToGrid(e.target.checked)} style={{ width: "auto", minHeight: 0 }} />
                Snap to 1 mm
              </label>
            </div>
            <div
              style={{ width: canvasWidth, height: canvasHeight, position: "relative", margin: "0 auto", backgroundColor: template.definition.background ?? "#fff", backgroundImage: snapToGrid ? "linear-gradient(to right, rgba(80,60,110,.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(80,60,110,.12) 1px, transparent 1px)" : undefined, backgroundSize: snapToGrid ? `${scale}px ${scale}px` : undefined, boxShadow: "0 8px 30px rgba(33,24,49,.18)", overflow: "hidden", touchAction: "none" }}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {elements.map((el) => (
                <div
                  key={el.id}
                  onPointerDown={(e) => { setSelectedId(el.id); if (!el.locked) beginDrag(e, el); }}
                  style={{
                    position: "absolute", left: el.x * scale, top: el.y * scale, width: el.w * scale, height: el.h * scale,
                    color: el.color ?? "#211831", background: el.background ?? "transparent",
                    fontSize: (el.fontSize ?? 12) * zoom, fontWeight: el.fontWeight ?? 500,
                    fontFamily: el.fontFamily ?? "Arial, sans-serif", textAlign: el.textAlign ?? "left",
                    border: `${el.borderWidth ?? 0}px solid ${el.color ?? "#512DA8"}`,
                    borderRadius: el.kind === "circle" ? "50%" : el.kind === "qr" ? 2 : 0, opacity: el.opacity ?? 1,
                    transform: `rotate(${el.rotation ?? 0}deg)`, cursor: el.locked ? "default" : "move", overflow: "hidden",
                    outline: selectedId === el.id ? "2px solid #D4AF37" : "none",
                    display: "flex", alignItems: "center", padding: el.kind === "text" ? "2px 4px" : 0,
                  }}
                >
                  {el.kind === "qr" ? previewQr
                    ? <img src={previewQr} alt="Real secure attendance QR preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    : <span style={{ fontSize: 10, textAlign: "center", padding: 4 }}>Secure QR is generated from authorized record data</span>
                    : (el.kind === "image" || el.kind === "photo" || el.kind === "logo") && el.assetUrl ? <ArtworkImage src={el.assetUrl} alt={el.text || "Uploaded artwork"} unavailableLabel={t("ui.n.idCardsArtworkMissingLabel")} fit={el.objectFit ?? "contain"} style={{ width: "100%", height: "100%" }} />
                    : el.kind === "photo" ? (studentPhotoUrl
                      ? <ArtworkImage src={studentPhotoUrl} alt="Student photograph" unavailableLabel={t("ui.n.idCardsArtworkMissingLabel")} fit="cover" variant="photo" style={{ width: "100%", height: "100%" }} />
                      : <span style={{ fontSize: 10, textAlign: "center", padding: 4 }}>{el.text || "Student photo"}</span>)
                    : el.kind === "logo" ? <img src="/brand/logo.png" alt="Sipsara logo" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                    : el.kind === "signature" || el.kind === "seal" || el.kind === "barcode"
                      ? <span style={{ fontSize: 10, textAlign: "center", padding: 4 }}>{el.text}</span>
                      : resolveBinding(el.binding, previewStudent, locale, hiddenCardFields(template?.definition)) ?? (el.binding ? `{{${el.binding}}}` : el.text)}
                  {selectedId === el.id && !el.locked && <button
                    type="button"
                    aria-label="Resize selected element"
                    title="Drag to resize"
                    onPointerDown={(e) => { e.stopPropagation(); beginDrag(e, el, "resize"); }}
                    onPointerUp={(e) => { e.stopPropagation(); endDrag(); }}
                    onPointerCancel={endDrag}
                    style={{ position: "absolute", right: 0, bottom: 0, width: 10, height: 10, minHeight: 0, padding: 0, border: "1px solid #fff", background: "#D4AF37", cursor: "nwse-resize", touchAction: "none" }}
                  />}
                </div>
              ))}
            </div>
          </main>

          <aside style={{ border: "1px solid var(--line)", borderRadius: "12px", background: "var(--white)", padding: ".75rem" }}>
            <b>Properties</b>
            {selected ? <div style={{ marginTop: ".75rem" }}>
              {selected.kind === "text" && <>
                <label>Text</label><input disabled={selected.locked} value={selected.text ?? ""} onChange={(e) => updateSelected({ text: e.target.value })} />
                <label style={{ marginTop: 8 }}>Dynamic field</label>
                <select disabled={selected.locked} value={selected.binding ?? ""} onChange={(e) => updateSelected({ binding: e.target.value || undefined })}>
                  <option value="">None</option>
                  {CARD_FIELDS.map((f) => <option key={f.key} value={f.key}>{locale === "si" ? f.si : f.en}</option>)}
                  <option value="student.photo">Student photo</option>
                  <option value="certificate.number">Certificate number</option>
                  <option value="invoice.number">Invoice number</option>
                  <option value="payment.receiptNumber">Receipt number</option>
                </select>
                <label style={{ marginTop: 8 }}>Font family</label>
                <select disabled={selected.locked} value={selected.fontFamily ?? "Arial, sans-serif"} onChange={(e) => updateSelected({ fontFamily: e.target.value })}>
                  <option value="Arial, sans-serif">Arial</option>
                  <option value="Georgia, serif">Georgia</option>
                  <option value="sans-serif">Sinhala system font</option>
                  <option value="serif">Serif</option>
                </select>
                <label style={{ marginTop: 8 }}>Text alignment</label>
                <select disabled={selected.locked} value={selected.textAlign ?? "left"} onChange={(e) => updateSelected({ textAlign: e.target.value as Element["textAlign"] })}>
                  <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
                </select>
              </>}
              {(["x", "y", "w", "h", "fontSize", "opacity", "rotation"] as (keyof Element)[]).map((key) => (
                <div key={key} style={{ marginTop: 8 }}>
                  <label style={{ textTransform: "capitalize" }}>{key === "w" ? "Width" : key === "h" ? "Height" : key}</label>
                  <input disabled={selected.locked} type="number" value={Number(selected[key] ?? (key === "opacity" ? 1 : 0))} onChange={(e) => updateSelected({ [key]: Number(e.target.value) })} />
                </div>
              ))}
              <label style={{ marginTop: 8 }}>Text colour</label><input disabled={selected.locked} type="color" value={selected.color ?? "#211831"} onChange={(e) => updateSelected({ color: e.target.value })} />
              <label style={{ marginTop: 8 }}>Background</label><input disabled={selected.locked} type="color" value={selected.background ?? "#FFFFFF"} onChange={(e) => updateSelected({ background: e.target.value })} />
              {(selected.kind === "image" || (selected.kind === "photo" && !!selected.assetUrl)) && <><label style={{ marginTop: 8 }}>Image fitting</label><select disabled={selected.locked} value={selected.objectFit ?? "contain"} onChange={(e) => updateSelected({ objectFit: e.target.value as Element["objectFit"] })}><option value="contain">Contain</option><option value="cover">Cover / crop</option></select></>}
              <label style={{ marginTop: 8 }}>Layer order</label>
              <div className="row">
                <button className="btn btn-ghost btn-sm" onClick={() => moveLayer(1)} disabled={selected.locked || elements.findIndex((e) => e.id === selected.id) === elements.length - 1}>Bring forward</button>
                <button className="btn btn-ghost btn-sm" onClick={() => moveLayer(-1)} disabled={selected.locked || elements.findIndex((e) => e.id === selected.id) === 0}>Send backward</button>
              </div>
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => alignSelected("left")} disabled={selected.locked}>Align left</button>
                <button className="btn btn-ghost btn-sm" onClick={() => alignSelected("center")} disabled={selected.locked}>Center</button>
              </div>
              <div className="row" style={{ marginTop: 6 }}>
                <button className="btn btn-ghost btn-sm" onClick={() => alignSelected("top")} disabled={selected.locked}>Align top</button>
                <button className="btn btn-ghost btn-sm" onClick={() => alignSelected("middle")} disabled={selected.locked}>Middle</button>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <button className="icon-btn" onClick={duplicate} title="Duplicate" disabled={selected.locked}><Copy size={15} /></button>
                <button className="icon-btn" onClick={() => updateSelected({ locked: !selected.locked })} title={selected.locked ? "Unlock" : "Lock"}>{selected.locked ? "Unlock" : "Lock"}</button>
                <button className="icon-btn" onClick={removeSelected} title="Delete" disabled={selected.locked}><Trash2 size={15} /></button>
              </div>
            </div> : <p className="muted" style={{ fontSize: 13 }}>Select an element.</p>}
            {studentIdDesigner && <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
              <b>{t("ui.n.cardOptions")}</b>
              <p className="muted" style={{ margin: "6px 0", fontSize: 12 }}>{t("ui.n.cardOrientation")}: {template.orientation}</p>
              <div className="row">
                <button className={`btn btn-sm ${template.orientation === "landscape" ? "btn-primary" : "btn-ghost"}`} onClick={() => setCardOrientation("landscape")}>{t("ui.n.horizontal")}</button>
                <button className={`btn btn-sm ${template.orientation === "portrait" ? "btn-primary" : "btn-ghost"}`} onClick={() => setCardOrientation("portrait")}>{t("ui.n.vertical")}</button>
              </div>
              <label style={{ marginTop: 12 }}>{t("ui.n.cardBackground")}</label>
              <input type="color" value={template.definition.background ?? "#FFFFFF"} onChange={(e) => { setTemplate({ ...template, definition: { ...template.definition, background: e.target.value } }); markTemplateDirty(); }} />
              <fieldset style={{ marginTop: 12, border: "1px solid var(--line)", borderRadius: 10, padding: ".5rem .75rem" }}>
                <legend style={{ fontSize: 12, fontWeight: 700 }}>{t("ui.n.cardPrivacy")}</legend>
                <p className="muted" style={{ fontSize: 12, margin: "0 0 .4rem" }}>{t("ui.n.cardPrivacyHint")}</p>
                {SENSITIVE_CARD_FIELDS.map((key) => {
                  const f = CARD_FIELDS.find((x) => x.key === key)!;
                  const hidden = hiddenCardFields(template.definition).includes(key);
                  return <label key={key} style={{ display: "flex", gap: ".5rem", alignItems: "center", fontSize: 13, margin: ".2rem 0" }}>
                    <input type="checkbox" checked={!hidden} onChange={(e) => {
                      const cur = hiddenCardFields(template.definition).filter((x) => x !== key);
                      setTemplate({ ...template, definition: { ...template.definition, hiddenFields: e.target.checked ? cur : [...cur, key] } }); markTemplateDirty();
                    }} />{locale === "si" ? f.si : f.en}
                  </label>;
                })}
              </fieldset>
              {previewStudent && <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>{t("ui.n.previewData")}: {previewStudent.fullNameEn} · {previewStudent.studentNo}</p>}
            </div>}
          </aside>
        </> : <main style={{ border: "1px solid var(--line)", borderRadius: 12, padding: "3rem", textAlign: "center", background: "var(--white)" }}>
          <h2>Document Studio</h2>
          <p>Select a template or create one to begin.</p>
        </main>}
      </div>

      {create && <CreateTemplate defaultType={requestedType ?? undefined} onClose={() => setCreate(false)} onCreated={(row) => { setCreate(false); void load(); openTemplate(row); }} />}
    </>
  );
}
