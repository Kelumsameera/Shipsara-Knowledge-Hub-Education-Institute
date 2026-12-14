'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BarChart3,
  CalendarDays,
  Check,
  CircleCheck,
  Clock,
  DoorOpen,
  EllipsisVertical,
  Flag,
  GraduationCap,
  Landmark,
  LogIn,
  LogOut,
  MessageSquareMore,
  Minus,
  Save,
  ScanLine,
  Search,
  ShieldAlert,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import './manual.css';
import { ApiError, api, errorMessage } from '@/lib/api';
import { colomboYmd, fmtTime } from '@/lib/format';
import { pick, useLocale, useT } from '@/lib/i18n';
import { PortalShell, can, useMe } from '@/components/Portal';
import { ArtworkImage } from '@/components/ArtworkImage';
import { AddToClass } from '@/components/AddToClass';
import { Dialog, Input, Select, Textarea, useConfirm, useToast } from '@/components/Ui';

type Branch = { id: string; code: string; name: string; nameSi?: string | null };
type ClassItem = {
  id: string;
  code: string;
  nameEn: string;
  nameSi?: string | null;
  branchId: string;
  mode: string;
};
type SessionItem = {
  id: string;
  classId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  kind: string;
  attendanceOpen: boolean;
  note?: string | null;
  classroom?: { id: string; name: string } | null;
  class: {
    id: string;
    code: string;
    nameEn: string;
    nameSi?: string | null;
    branchId: string;
    mode: string;
    branch?: Branch | null;
  };
  counts: { enrolled: number; present: number; late: number; absent: number; excused: number; notMarked: number };
};

type RosterRow = {
  id: string;
  studentNo: string | null;
  fullNameEn: string;
  fullNameSi?: string | null;
  preferredName?: string | null;
  hasPhoto?: boolean;
  photoUrl?: string | null;
  attendance: {
    status: string;
    checkInAt?: string | null;
    checkOutAt?: string | null;
    updatedAt?: string | null;
  } | null;
  source: 'QR' | 'MANUAL' | 'MIXED' | null;
  hasQrRecord?: boolean;
  durationMinutes?: number | null;
  lastEvent?: {
    type: string;
    source: string;
    deviceTime: string;
    serverReceivedAt: string;
    reason?: string | null;
    recordedBy?: string | null;
  } | null;
};

type DraftAction = 'MARK_STATUS' | 'CHECK_IN' | 'CHECK_OUT' | 'EDIT_TIMES' | 'CLEAR';
type DraftEntry = {
  studentId: string;
  /** Stable for the lifetime of a draft so a retried save cannot append a second event. */
  idempotencyKey: string;
  action: DraftAction;
  status?: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  checkInAt?: string | null;
  checkOutAt?: string | null;
  reason?: string;
  notifyParents?: boolean;
};

/** Everyone who came and was not late. Their arrival time must survive a plain "present" click. */
const ATTENDED = new Set(['PRESENT', 'CHECKED_IN', 'CHECKED_OUT', 'EARLY_DEPARTURE']);

function toColomboInput(iso?: string | null): string {
  if (!iso) return '';
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + 19_800_000).toISOString().slice(0, 16);
}

function fromColomboInput(val: string): string | null {
  if (!val) return null;
  const d = new Date(`${val}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function calcDuration(inIso?: string | null, outIso?: string | null): number | null {
  if (!inIso || !outIso) return null;
  const a = new Date(inIso).getTime();
  const b = new Date(outIso).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 60_000);
}

/** Keep the same key while a draft is edited or retried; a new intent gets a new key. */
function draftKey(existing?: DraftEntry): string {
  return (
    existing?.idempotencyKey ??
    globalThis.crypto?.randomUUID?.() ??
    `ma-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

function effectiveRow(row: RosterRow, draft?: DraftEntry) {
  const savedStatus = row.attendance?.status ?? 'NOT_MARKED';
  const savedIn = row.attendance?.checkInAt ?? null;
  const savedOut = row.attendance?.checkOutAt ?? null;
  if (!draft) {
    return {
      status: savedStatus,
      checkInAt: savedIn,
      checkOutAt: savedOut,
      durationMinutes: row.durationMinutes ?? calcDuration(savedIn, savedOut),
      reason: row.lastEvent?.reason ?? '',
      dirty: false,
    };
  }
  if (draft.action === 'CLEAR') {
    return {
      status: 'NOT_MARKED',
      checkInAt: null,
      checkOutAt: null,
      durationMinutes: null,
      reason: draft.reason ?? '',
      dirty: true,
    };
  }
  const nextIn = draft.checkInAt !== undefined ? draft.checkInAt : savedIn;
  const nextOut = draft.checkOutAt !== undefined ? draft.checkOutAt : savedOut;
  let nextStatus = draft.status ?? savedStatus;
  if (draft.action === 'CHECK_IN' && !draft.status) {
    nextStatus = savedStatus === 'LATE' ? 'LATE' : 'CHECKED_IN';
  } else if (draft.action === 'CHECK_OUT' && !draft.status) {
    nextStatus = 'CHECKED_OUT';
  }
  return {
    status: nextStatus,
    checkInAt: nextIn,
    checkOutAt: nextOut,
    durationMinutes: calcDuration(nextIn, nextOut),
    reason: draft.reason ?? row.lastEvent?.reason ?? '',
    dirty: true,
  };
}

function ManualAttendanceInner() {
  const t = useT();
  const l = useLocale();
  const me = useMe();
  const toast = useToast();
  const { ask, node: confirmNode } = useConfirm();
  const searchParams = useSearchParams();

  const initialDate = searchParams.get('date') || colomboYmd(new Date());
  const initialClassId = searchParams.get('classId') || '';
  const initialSessionId = searchParams.get('sessionId') || '';

  const [date, setDate] = useState(initialDate);
  const [branchId, setBranchId] = useState(searchParams.get('branchId') || '');
  const [classId, setClassId] = useState(initialClassId);
  const [sessionId, setSessionId] = useState('');

  const contextRequest = useRef(0),
    rosterRequest = useRef(0);
  const [ctx, setCtx] = useState<{ branches: Branch[]; classes: ClassItem[]; sessions: SessionItem[] } | null>(
    null,
  );
  const [ctxLoading, setCtxLoading] = useState(true);
  const [ctxError, setCtxError] = useState<string | null>(null);

  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [sessionMeta, setSessionMeta] = useState<SessionItem | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  /** Remarks typed in the table, kept apart from the marks so a note can be written before or after marking. */
  const [notes, setNotes] = useState<Record<string, string>>({});
  /** Class time used when the day has no session on the timetable. */
  const [newTime, setNewTime] = useState(() => {
    const hour = Number(toColomboInput(new Date().toISOString()).slice(11, 13));
    const at = (h: number) => (h > 23 ? '23:59' : String(h).padStart(2, '0') + ':00');
    return { start: at(hour), end: at(hour + 2) };
  });
  const pendingNotice = useRef<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [noteFor, setNoteFor] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [bulkStatus, setBulkStatus] = useState<'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'NOT_MARKED'>(
    'PRESENT',
  );
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [saving, setSaving] = useState(false);

  // Per-student Times / Note edit modal
  const [editStudent, setEditStudent] = useState<RosterRow | null>(null);
  const [editStatus, setEditStatus] = useState<'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED'>('PRESENT');
  const [editIn, setEditIn] = useState('');
  const [editOut, setEditOut] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editNotify, setEditNotify] = useState<boolean>(false);

  // Overwrite confirmation modal
  const [overwriteDialog, setOverwriteDialog] = useState<{
    total: number;
    qr: number;
    finalizeAfterSave: boolean;
  } | null>(null);
  const [overwriteReason, setOverwriteReason] = useState('');
  const [reasonDialog, setReasonDialog] = useState<{ finalizeAfterSave: boolean } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [globalNotifyParents, setGlobalNotifyParents] = useState(false);

  const dirtyList = useMemo(() => Object.values(drafts), [drafts]);
  const dirtyCount = dirtyList.length;

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyCount > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyCount]);

  useEffect(() => {
    if (!dirtyCount) return;
    function warn(e: MouseEvent) {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (
        link &&
        !e.ctrlKey &&
        !e.metaKey &&
        link.getAttribute('target') !== '_blank' &&
        !window.confirm(t('ath.unsavedLeaveWarning'))
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    document.addEventListener('click', warn, true);
    return () => document.removeEventListener('click', warn, true);
  }, [dirtyCount, t]);

  const loadContext = useCallback(
    async (d: string, b: string, c: string, preferred?: string) => {
      const request = ++contextRequest.current;
      setCtxLoading(true);
      setCtxError(null);
      try {
        const sp = new URLSearchParams({ date: d });
        if (preferred) sp.set('sessionId', preferred);
        const { data } = await api<{
          date: string;
          branches: Branch[];
          classes: ClassItem[];
          sessions: SessionItem[];
        }>('/attendance/manual/sessions?' + sp);
        if (request !== contextRequest.current) return;
        setCtx(data);
        setDate(data.date);
        const choices = data.sessions.filter((x) => (!b || x.class.branchId === b) && (!c || x.classId === c));
        const chosen = preferred
          ? data.sessions.find((x) => x.id === preferred)
          : (choices.find((x) => x.attendanceOpen) ?? choices.find((x) => x.counts.enrolled > 0) ?? choices[0]);
        setSessionId(chosen?.id ?? '');
        setClassId(chosen?.classId ?? c);
        setBranchId(chosen?.class.branchId ?? data.classes.find((x) => x.id === c)?.branchId ?? b);
      } catch (e) {
        if (request === contextRequest.current) {
          setCtx(null);
          setSessionId('');
          setCtxError(e instanceof ApiError && e.status === 403 ? t('errors.forbidden') : errorMessage(e, t));
        }
      } finally {
        if (request === contextRequest.current) setCtxLoading(false);
      }
    },
    [t],
  );

  const initial = useRef({ date: initialDate, branchId, classId: initialClassId, sessionId: initialSessionId });
  useEffect(() => {
    const pending = contextRequest;
    const f = initial.current;
    void loadContext(f.date, f.branchId, f.classId, f.sessionId);
    return () => {
      pending.current++;
    };
  }, [loadContext]);

  const loadRoster = useCallback(
    async (sid: string, classId?: string) => {
      const request = ++rosterRequest.current;
      setRoster([]);
      setSessionMeta(null);
      setRosterError(null);
      setRosterLoading(!!sid || !!classId);
      setSelected({});
      setDrafts({});
      setNotes({});
      if (!sid && !classId) return;
      try {
        // The roster endpoint wraps the row list and the session metadata in one payload.
        // A chosen session always wins: on a day with two sessions the class roster carries no marks at all.
        const url = sid
          ? '/attendance/sessions/' + sid + '/roster'
          : '/attendance/classes/' + classId + '/roster?date=' + encodeURIComponent(date);
        const res = await api<{ data: RosterRow[] | RosterRow[]; meta?: { session?: SessionItem | null } }>(url);
        if (request !== rosterRequest.current) return;
        const payload = Array.isArray(res.data) ? res.data : res.data.data;
        setRoster(payload ?? []);
        setSessionMeta(Array.isArray(res.data) ? null : (res.data.meta?.session ?? null));
      } catch (e) {
        if (request === rosterRequest.current)
          setRosterError(e instanceof ApiError && e.status === 403 ? t('errors.forbidden') : errorMessage(e, t));
      } finally {
        if (request === rosterRequest.current) setRosterLoading(false);
      }
    },
    [t, date],
  );
  // Without a session the roster waits for the day's sessions. With one, refreshing that list must not reset the page.
  const waitingForDay = ctxLoading && !sessionId;
  useEffect(() => {
    if (waitingForDay) return;
    setSearch('');
    setStatusFilter('ALL');
    setSourceFilter('ALL');
    setSavedNotice(pendingNotice.current);
    pendingNotice.current = null;
    const pending = rosterRequest;
    void loadRoster(sessionId, sessionId ? undefined : classId || undefined);
    return () => {
      pending.current++;
    };
  }, [sessionId, classId, waitingForDay, loadRoster]);

  const activeSession = useMemo(
    () => (sessionMeta?.id === sessionId ? sessionMeta : ctx?.sessions.find((s) => s.id === sessionId)),
    [ctx?.sessions, sessionId, sessionMeta],
  );

  const isHistoricalSession = useMemo(() => {
    if (!activeSession) return false;
    return activeSession.status === 'COMPLETED' || Date.now() > new Date(activeSession.endsAt).getTime();
  }, [activeSession]);

  useEffect(() => {
    setGlobalNotifyParents(!isHistoricalSession);
  }, [sessionId, isHistoricalSession]);

  const guardUnsaved = async () => {
    if (dirtyCount === 0) return true;
    return ask(t('ath.unsavedLeaveWarning'), false);
  };

  async function changeFilters(b: string, c: string, d: string, sid?: string) {
    if (saving || !d || !(await guardUnsaved())) return;
    if (sid === sessionId && sid) return;
    setDrafts({});
    setSelected({});
    setSessionMeta(null);
    setRoster([]);
    setSessionId('');
    setBranchId(b);
    setClassId(c);
    setDate(d);
    if (sid) {
      const session = ctx?.sessions.find((s) => s.id === sid);
      if (session) {
        setBranchId(session.class.branchId);
        setClassId(session.classId);
        setSessionId(session.id);
      }
    } else await loadContext(d, b, c);
  }

  const filteredClasses = useMemo(() => {
    const all = ctx?.classes ?? [];
    return branchId ? all.filter((c) => c.branchId === branchId) : all;
  }, [ctx?.classes, branchId]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((r) => {
      const eff = effectiveRow(r, drafts[r.id]);
      if (q) {
        const hay =
          `${r.fullNameEn} ${r.fullNameSi ?? ''} ${r.preferredName ?? ''} ${r.studentNo ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'PRESENT_GROUP') {
          if (!ATTENDED.has(eff.status)) return false;
        } else if (eff.status !== statusFilter) {
          return false;
        }
      }
      if (sourceFilter !== 'ALL') {
        if ((r.source ?? 'NONE') !== sourceFilter) return false;
      }
      return true;
    });
  }, [roster, drafts, search, statusFilter, sourceFilter]);

  const counts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    let notMarked = 0;
    for (const r of roster) {
      const st = effectiveRow(r, drafts[r.id]).status;
      if (ATTENDED.has(st)) present += 1;
      else if (st === 'LATE') late += 1;
      else if (st === 'ABSENT') absent += 1;
      else if (st === 'EXCUSED') excused += 1;
      else notMarked += 1;
    }
    return { enrolled: roster.length, present, late, absent, excused, notMarked };
  }, [roster, drafts]);

  const selectedIds = useMemo(() => Object.keys(selected).filter((id) => selected[id]), [selected]);
  const allVisibleSelected = filteredRoster.length > 0 && filteredRoster.every((r) => selected[r.id]);

  /** A student who was scanned in is already present: marking present again must not replace the scan. */
  const alreadySaved = (saved: string, target: string) =>
    target === saved || (target === 'PRESENT' && ATTENDED.has(saved));

  const stageStatus = (row: RosterRow, target: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' | 'NOT_MARKED') => {
    const savedStatus = row.attendance?.status ?? 'NOT_MARKED';
    setSavedNotice(null);
    setDrafts((prev) => {
      const next = { ...prev };
      const existingDraft = prev[row.id];
      if (
        existingDraft &&
        ['CHECK_IN', 'CHECK_OUT', 'EDIT_TIMES'].includes(existingDraft.action) &&
        target !== 'NOT_MARKED'
      ) {
        next[row.id] = { ...existingDraft, status: target };
        return next;
      }
      if (alreadySaved(savedStatus, target)) {
        delete next[row.id];
        return next;
      }
      if (target === 'NOT_MARKED') {
        if (savedStatus === 'NOT_MARKED') delete next[row.id];
        else
          next[row.id] = {
            studentId: row.id,
            idempotencyKey: draftKey(existingDraft),
            action: 'CLEAR',
            reason: existingDraft?.reason,
          };
        return next;
      }
      next[row.id] = {
        studentId: row.id,
        idempotencyKey: draftKey(existingDraft),
        action: 'MARK_STATUS',
        status: target,
        reason: existingDraft?.reason,
        notifyParents: existingDraft?.notifyParents,
      };
      return next;
    });
  };

  /** Clicking the chosen mark again takes it back: first the unsaved change, then the saved mark. */
  const toggleStatus = (row: RosterRow, target: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED', pressed: boolean) => {
    if (!pressed) return stageStatus(row, target);
    if (!drafts[row.id]) return stageStatus(row, 'NOT_MARKED');
    setSavedNotice(null);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[row.id];
      return next;
    });
  };

  const stageQuickCheckIn = (row: RosterRow) => {
    const nowIso = new Date().toISOString();
    const isLateNow = activeSession
      ? Date.now() > new Date(activeSession.startsAt).getTime() + 10 * 60_000
      : false;
    setDrafts((prev) => ({
      ...prev,
      [row.id]: {
        studentId: row.id,
        idempotencyKey: draftKey(prev[row.id]),
        action: 'CHECK_IN',
        status: prev[row.id]?.status ?? (isLateNow ? 'LATE' : 'PRESENT'),
        checkInAt: nowIso,
        reason: prev[row.id]?.reason,
        notifyParents: prev[row.id]?.notifyParents,
      },
    }));
  };

  const stageQuickCheckOut = (row: RosterRow) => {
    const nowIso = new Date().toISOString();
    setDrafts((prev) => ({
      ...prev,
      [row.id]: {
        studentId: row.id,
        idempotencyKey: draftKey(prev[row.id]),
        action: 'CHECK_OUT',
        checkInAt: prev[row.id]?.checkInAt ?? row.attendance?.checkInAt ?? null,
        checkOutAt: nowIso,
        reason: prev[row.id]?.reason,
        notifyParents: prev[row.id]?.notifyParents,
      },
    }));
  };

  const applyBulk = (
    targetStatus: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'NOT_MARKED',
    useSelectionOnly: boolean,
  ) => {
    const targets = useSelectionOnly ? roster.filter((r) => selected[r.id]) : roster;
    if (!targets.length) return;
    setSavedNotice(null);
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of targets) {
        const savedStatus = row.attendance?.status ?? 'NOT_MARKED';
        const existing = prev[row.id];
        if (
          existing &&
          ['CHECK_IN', 'CHECK_OUT', 'EDIT_TIMES'].includes(existing.action) &&
          targetStatus !== 'NOT_MARKED'
        ) {
          next[row.id] = { ...existing, status: targetStatus };
          continue;
        }
        if (targetStatus === 'NOT_MARKED') {
          if (savedStatus === 'NOT_MARKED') delete next[row.id];
          else
            next[row.id] = {
              studentId: row.id,
              idempotencyKey: draftKey(existing),
              action: 'CLEAR',
              reason: existing?.reason,
            };
        } else if (alreadySaved(savedStatus, targetStatus)) {
          delete next[row.id];
        } else {
          next[row.id] = {
            studentId: row.id,
            idempotencyKey: draftKey(existing),
            action: 'MARK_STATUS',
            status: targetStatus,
            reason: existing?.reason,
          };
        }
      }
      return next;
    });
  };

  const openTimesModal = (row: RosterRow) => {
    const eff = effectiveRow(row, drafts[row.id]);
    const baseStatus = (
      ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].includes(eff.status)
        ? eff.status
        : eff.status === 'CHECKED_IN' || eff.status === 'CHECKED_OUT'
          ? 'PRESENT'
          : 'PRESENT'
    ) as 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
    setEditStudent(row);
    setEditStatus(baseStatus);
    setEditIn(toColomboInput(eff.checkInAt));
    setEditOut(toColomboInput(eff.checkOutAt));
    setEditReason(notes[row.id] ?? drafts[row.id]?.reason ?? '');
    setEditNotify(drafts[row.id]?.notifyParents ?? globalNotifyParents);
  };

  const applyTimesModal = () => {
    if (!editStudent) return;
    const inIso = fromColomboInput(editIn);
    const outIso = fromColomboInput(editOut);
    const hasTimes = !!inIso || !!outIso || !!editStudent.attendance?.checkInAt;
    if (inIso && outIso && new Date(outIso).getTime() <= new Date(inIso).getTime()) {
      toast(false, t('errors.endBeforeStart'));
      return;
    }
    if (hasTimes && editReason.trim().length < 3) {
      toast(false, t('errors.reasonRequired'));
      return;
    }
    setDrafts((prev) => ({
      ...prev,
      [editStudent.id]: {
        studentId: editStudent.id,
        idempotencyKey: draftKey(prev[editStudent.id]),
        action: hasTimes ? 'EDIT_TIMES' : 'MARK_STATUS',
        status: editStatus,
        checkInAt: inIso,
        checkOutAt: outIso,
        reason: editReason.trim() || undefined,
        notifyParents: editNotify,
      },
    }));
    setNotes((prev) => ({ ...prev, [editStudent.id]: editReason }));
    setSavedNotice(null);
    setEditStudent(null);
  };

  const submitSave = async (opts?: {
    confirmOverwriteQr?: boolean;
    confirmOverwriteExisting?: boolean;
    reason?: string;
    finalizeAfterSave?: boolean;
  }) => {
    if (!sessionId && !classId) return;
    const open = !activeSession || activeSession.attendanceOpen;
    if (dirtyList.length === 0 && !opts?.finalizeAfterSave) return;
    const overwrites = dirtyList.filter((d) => {
      const row = roster.find((r) => r.id === d.studentId);
      return (
        row?.attendance && !(d.action === 'CHECK_OUT' && row.attendance.checkInAt && !row.attendance.checkOutAt)
      );
    });
    if (overwrites.length && !opts?.confirmOverwriteExisting) {
      setOverwriteDialog({
        total: overwrites.length,
        qr: overwrites.filter((d) => roster.find((r) => r.id === d.studentId)?.hasQrRecord).length,
        finalizeAfterSave: !!opts?.finalizeAfterSave,
      });
      return;
    }
    const providedReason = opts?.reason?.trim() ?? '';
    const noteOf = (d: DraftEntry) => (notes[d.studentId] ?? d.reason ?? '').trim();
    const needsReason = dirtyList.some((d) => {
      if (providedReason.length >= 3) return false;
      const short = noteOf(d).length < 3;
      if (
        activeSession?.status === 'COMPLETED' ||
        (!open && (d.status === 'ABSENT' || d.status === 'EXCUSED')) ||
        d.action === 'CLEAR' ||
        d.action === 'EDIT_TIMES'
      )
        return short;
      return (
        (!open || isHistoricalSession) &&
        ['CHECK_IN', 'CHECK_OUT'].includes(d.action) &&
        short
      );
    });
    if (needsReason) {
      setReasonDialog({ finalizeAfterSave: !!opts?.finalizeAfterSave });
      return;
    }
    setSaving(true);
    try {
      // Asking again after a failed save returns the same session, never a second one.
      const sid =
        sessionId ||
        (
          await api<{ id: string }>(`/attendance/classes/${classId}/session`, {
            method: 'POST',
            body: { date, startTime: newTime.start, endTime: newTime.end },
          })
        ).data.id;
      const res = await api<{ updated: number; finalized: boolean }>(`/attendance/sessions/${sid}/manual`, {
        method: 'POST',
        body: {
          entries: dirtyList.map((d) => ({
            studentId: d.studentId,
            idempotencyKey: d.idempotencyKey,
            action: d.action,
            status: d.status,
            checkInAt: d.action === 'MARK_STATUS' || d.action === 'CLEAR' ? undefined : d.checkInAt,
            checkOutAt: d.action === 'MARK_STATUS' || d.action === 'CLEAR' ? undefined : d.checkOutAt,
            reason: (noteOf(d).length >= 3 ? noteOf(d) : providedReason || noteOf(d)) || undefined,
            confirmOverwriteQr: !!opts?.confirmOverwriteQr,
            confirmOverwriteExisting: !!opts?.confirmOverwriteExisting,
            notifyParents: ['CHECK_IN', 'CHECK_OUT', 'EDIT_TIMES'].includes(d.action)
              ? (d.notifyParents ?? globalNotifyParents)
              : undefined,
          })),
          reason: providedReason || undefined,
          confirmOverwriteQr: !!opts?.confirmOverwriteQr,
          confirmOverwriteExisting: !!opts?.confirmOverwriteExisting,
          finalizeAfterSave: !!opts?.finalizeAfterSave,
        },
      });
      setOverwriteDialog(null);
      setOverwriteReason('');
      setReasonDialog(null);
      setReasonText('');
      const said = res.data.finalized ? t('ath.finalizedSaved') : t('ath.savedCount', { n: res.data.updated });
      toast(true, said);
      if (!sessionId) pendingNotice.current = said;
      else await loadRoster(sid);
      await loadContext(date, branchId, classId, sid);
      setSavedNotice(said);
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.status === 409 &&
        (e.code === 'QR_OVERWRITE_CONFIRM_REQUIRED' || e.code === 'OVERWRITE_CONFIRM_REQUIRED')
      ) {
        const det = (e.details ?? {}) as { total?: number; qrCount?: number; studentIds?: string[] };
        setReasonDialog(null);
        setOverwriteDialog({
          total: det.total ?? det.studentIds?.length ?? dirtyList.length,
          qr: det.qrCount ?? (e.code === 'QR_OVERWRITE_CONFIRM_REQUIRED' ? (det.studentIds?.length ?? 1) : 0),
          finalizeAfterSave: !!opts?.finalizeAfterSave,
        });
      } else {
        toast(false, errorMessage(e, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleOpenCloseSession = async () => {
    if (!activeSession) return;
    if (activeSession.attendanceOpen) {
      const question = counts.notMarked
        ? t('ath.finalizeConfirm')
        : t('ath.submitConfirm', { n: counts.absent });
      if (!(await ask(question, counts.notMarked > 0))) return;
      if (dirtyCount > 0) {
        await submitSave({ finalizeAfterSave: true });
        return;
      }
      setSaving(true);
      try {
        await api(`/attendance/sessions/${activeSession.id}/close`, { method: 'POST', body: {} });
        toast(true, t('ath.finalizedSaved'));
        await loadRoster(activeSession.id);
        await loadContext(date, branchId, classId, activeSession.id);
        setSavedNotice(t('ath.finalizedSaved'));
      } catch (e) {
        toast(false, errorMessage(e, t));
      } finally {
        setSaving(false);
      }
    } else {
      setSaving(true);
      try {
        await api(`/attendance/sessions/${activeSession.id}/open`, { method: 'POST', body: {} });
        await loadContext(date, branchId, classId, activeSession.id);
        if (!dirtyCount) await loadRoster(activeSession.id);
        else setSessionMeta(null);
      } catch (e) {
        toast(false, errorMessage(e, t));
      } finally {
        setSaving(false);
      }
    }
  };

  const canManageSession = can(me, 'attendance.scan') || can(me, 'attendance.correct');

  const busy = saving || ctxLoading || rosterLoading;
  const sources = { QR: t('ath.sourceQr'), MANUAL: t('ath.sourceManual'), MIXED: t('ath.sourceMixed') };
  const marks = [
    ['PRESENT', 'P'],
    ['ABSENT', 'A'],
    ['LATE', 'L'],
    ['EXCUSED', 'E'],
  ] as const;
  const chooseAll = (value: boolean) =>
    setSelected((prev) => ({ ...prev, ...Object.fromEntries(filteredRoster.map((r) => [r.id, value])) }));
  const ready = (!!activeSession || (!!classId && can(me, 'attendance.scan'))) && !busy && !rosterError;
  const canFinalize = can(me, 'attendance.scan') && !!activeSession?.attendanceOpen;
  const cards = [
    ['ALL', Users, t('ath.enrolled'), counts.enrolled],
    ['PRESENT_GROUP', Check, t('attendanceStatus.PRESENT'), counts.present],
    ['ABSENT', X, t('attendanceStatus.ABSENT'), counts.absent],
    ['LATE', Clock, t('attendanceStatus.LATE'), counts.late],
    ['EXCUSED', Flag, t('attendanceStatus.EXCUSED'), counts.excused],
    ['NOT_MARKED', Minus, t('ath.notMarked'), counts.notMarked],
  ] as const;
  /** A saved mark keeps its saved note until the mark itself is changed. */
  const noteOfRow = (row: RosterRow) => {
    const draft = drafts[row.id];
    const locked = !draft && !!row.attendance;
    return { locked, text: locked ? (row.lastEvent?.reason ?? '') : (notes[row.id] ?? draft?.reason ?? '') };
  };
  const addButton = classId && can(me, 'enrollments.manage') && can(me, 'students.read') && (
    <button
      type="button"
      className="reg-btn"
      data-add-student
      disabled={busy}
      onClick={() => (dirtyCount ? toast(false, t('ath.saveFirst')) : setAddOpen(true))}
    >
      <UserPlus size={20} aria-hidden />
      {t('ath.addStudents')}
    </button>
  );
  const noteRow = roster.find((r) => r.id === noteFor);
  return (
    <div className="register-sheet">
      {confirmNode}
      <header className="register-card reg-head">
        <span className="reg-head-icon" aria-hidden>
          <CalendarDays size={30} />
        </span>
        <div>
          <h1>{t('ui.n.manualAttendance')}</h1>
          <p>{t('ath.manualSubtitle')}</p>
        </div>
        <nav aria-label={t('ath.otherScreens')}>
          {roster.length > 0 && addButton}
          {can(me, 'visits.scan') && (
            <Link className="reg-btn" href="/visits?purpose=PRACTICAL">
              <ScanLine size={20} aria-hidden />
              {t('ath.study')}
            </Link>
          )}
          <Link className="reg-btn" href="/admin/attendance/reports">
            <BarChart3 size={20} aria-hidden />
            {t('ui.n.attendanceReports')}
          </Link>
        </nav>
      </header>
      <fieldset className="register-card reg-filters" disabled={saving || ctxLoading}>
        <label>
          {t('ath.selectBranch')}
          <span>
            <Landmark size={20} aria-hidden />
            <select
              data-field="branch"
              value={branchId}
              onChange={(e) => void changeFilters(e.target.value, '', date)}
            >
              <option value="">{t('ath.allBranches')}</option>
              {ctx?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {l === 'si' && b.nameSi ? b.nameSi : b.name}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label>
          {t('ath.selectClass')}
          <span>
            <GraduationCap size={20} aria-hidden />
            <select
              data-field="class"
              value={classId}
              onChange={(e) => void changeFilters(branchId, e.target.value, date)}
            >
              <option value="">{t('ath.allClasses')}</option>
              {filteredClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {pick(c, 'name', l)} ({c.code})
                </option>
              ))}
            </select>
          </span>
        </label>
        <label>
          {t('ath.selectDate')}
          <span>
            <CalendarDays size={20} aria-hidden />
            <input
              type="date"
              value={date}
              onChange={(e) => void changeFilters(branchId, classId, e.target.value)}
            />
          </span>
        </label>
        <label>
          <em>
            {t('ath.session')} <small>({t('ath.optional')})</small>
          </em>
          <span>
            <Clock size={20} aria-hidden />
            <select
              data-field="session"
              value={sessionId}
              onChange={(e) => void changeFilters(branchId, classId, date, e.target.value)}
            >
              {!sessionId && <option value="">—</option>}
              {ctx?.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {fmtTime(s.startsAt, l)} – {fmtTime(s.endsAt, l)} · {s.class.code}
                </option>
              ))}
            </select>
          </span>
        </label>
      </fieldset>
      {ctxError || rosterError ? (
        <p className="register-card reg-message" role="alert">
          {ctxError || rosterError}
        </p>
      ) : rosterLoading || (ctxLoading && !activeSession) ? (
        <p className="register-card reg-message" role="status">
          {t('ath.loadingRoster')}
        </p>
      ) : !activeSession && !roster.length ? (
        <div className="register-card reg-message reg-empty">
          <p>{t(classId ? 'ath.emptyRoster' : 'ath.chooseClass')}</p>
          {addButton}
        </div>
      ) : (
        <>
          {!activeSession ? (
            <p className="register-card reg-banner" role="status">
              {t('ath.noSessionToSave')}
              <span className="reg-times">
                {(['start', 'end'] as const).map((k) => (
                  <label key={k}>
                    {t(k === 'start' ? 'ath.startTime' : 'ath.endTime')}
                    <input
                      type="time"
                      required
                      value={newTime[k]}
                      onChange={(e) => e.target.value && setNewTime({ ...newTime, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </span>
            </p>
          ) : (
            !activeSession.attendanceOpen && (
              <p className="register-card reg-banner">
                {t(activeSession.status === 'COMPLETED' ? 'ath.sessionSubmitted' : 'ath.sessionNotOpen')}
                {can(me, 'attendance.scan') && (
                  <button type="button" className="reg-btn" disabled={busy} onClick={toggleOpenCloseSession}>
                    <DoorOpen size={20} aria-hidden />
                    {t('ath.openSessionBtn')}
                  </button>
                )}
              </p>
            )
          )}
          {!roster.length ? (
            <div className="register-card reg-message reg-empty">
              <p role="status">{t('ath.emptyRoster')}</p>
              {addButton}
            </div>
          ) : (
            <fieldset className="reg-work" disabled={saving}>
              <div className="register-counts" role="group" aria-label={t('ath.filterStatus')}>
                {cards.map(([key, Icon, label, n]) => (
                  <button
                    type="button"
                    key={key}
                    data-status={key}
                    aria-pressed={statusFilter === key && sourceFilter === 'ALL'}
                    onClick={() => {
                      setSourceFilter('ALL');
                      setStatusFilter(statusFilter === key ? 'ALL' : key);
                    }}
                  >
                    <i aria-hidden>
                      <Icon size={26} strokeWidth={2.4} />
                    </i>
                    <span>{label}</span>
                    <b>{n}</b>
                  </button>
                ))}
              </div>
              <div className="reg-toolbar">
                <label className="register-search">
                  <Search size={20} aria-hidden />
                  <span className="sr-only">{t('ath.searchStudents')}</span>
                  <input
                    type="search"
                    placeholder={t('ath.searchStudents')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <select
                  data-field="filter"
                  aria-label={t('ath.filterStatus')}
                  value={sourceFilter === 'ALL' ? statusFilter : 'source:' + sourceFilter}
                  onChange={(e) => {
                    const source = e.target.value.startsWith('source:') ? e.target.value.slice(7) : 'ALL';
                    setSourceFilter(source);
                    setStatusFilter(source === 'ALL' ? e.target.value : 'ALL');
                  }}
                >
                  <option value="ALL">{t('ath.allStudents')}</option>
                  <optgroup label={t('ath.selectAttendance')}>
                    {cards.slice(1).map(([key, , label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t('ath.source')}>
                    {Object.entries(sources).map(([key, label]) => (
                      <option key={key} value={'source:' + key}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <button
                  type="button"
                  className="reg-btn reg-btn-good"
                  data-all="PRESENT"
                  onClick={() => applyBulk('PRESENT', false)}
                >
                  <Check size={20} aria-hidden />
                  {t('ath.markAllPresent')}
                </button>
                <button
                  type="button"
                  className="reg-btn reg-btn-bad"
                  data-all="ABSENT"
                  onClick={() => applyBulk('ABSENT', false)}
                >
                  <X size={20} aria-hidden />
                  {t('ath.markAllAbsent')}
                </button>
                <button
                  type="button"
                  className="reg-btn"
                  data-all="SELECTED"
                  onClick={() => (selectedIds.length ? setBulkOpen(true) : toast(false, t('ath.selectFirst')))}
                >
                  <Users size={20} aria-hidden />
                  {t('ath.bulkShort')}
                </button>
              </div>
              {!filteredRoster.length ? (
                <p className="register-card reg-message" role="status">
                  {t('ath.noMatches')}
                </p>
              ) : (
                <div className="register-card register-scroll">
                  <table className="register-table">
                    <thead>
                      <tr>
                        <th>
                          <input
                            type="checkbox"
                            aria-label={t('ath.selectMultiple')}
                            checked={allVisibleSelected}
                            onChange={(e) => chooseAll(e.target.checked)}
                          />
                        </th>
                        <th>#</th>
                        <th>{t('visits.student')}</th>
                        <th>{t('ath.studentId')}</th>
                        <th>{t('ath.selectAttendance')}</th>
                        <th>{t('ath.checkIn')}</th>
                        <th>{t('ath.checkOut')}</th>
                        <th>{t('ath.source')}</th>
                        <th>{t('ath.note')}</th>
                        <th>
                          <span className="sr-only">{t('ath.editTimesBtn')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRoster.map((row) => {
                        const eff = effectiveRow(row, drafts[row.id]);
                        const name = pick(row, 'fullName', l);
                        const initials = initialsOf(row.fullNameEn);
                        const source = eff.dirty ? 'MANUAL' : row.source;
                        return (
                          <tr key={row.id} data-dirty={eff.dirty} data-selected={!!selected[row.id]}>
                            <td className="reg-c-pick">
                              <input
                                type="checkbox"
                                aria-label={name}
                                checked={!!selected[row.id]}
                                onChange={(e) => setSelected({ ...selected, [row.id]: e.target.checked })}
                              />
                            </td>
                            <td className="reg-c-no">{roster.indexOf(row) + 1}</td>
                            <td className="reg-c-name">
                              <span className="reg-photo" aria-hidden>
                                {row.hasPhoto && row.photoUrl ? (
                                  <ArtworkImage
                                    src={row.photoUrl}
                                    alt=""
                                    fit="cover"
                                    variant="photo"
                                    unavailableLabel={initials}
                                    style={{ width: '100%', height: '100%' }}
                                  />
                                ) : (
                                  initials
                                )}
                              </span>
                              <b>{name}</b>
                            </td>
                            <td className="reg-c-id">{row.studentNo}</td>
                            <td className="reg-c-marks">
                              <div className="reg-keys" role="group" aria-label={name}>
                                {marks.map(([st, letter]) => {
                                  const pressed = st === 'PRESENT' ? ATTENDED.has(eff.status) : eff.status === st;
                                  const label = t('attendanceStatus.' + st);
                                  return (
                                    <button
                                      type="button"
                                      key={st}
                                      className={'reg-key ' + st}
                                      aria-pressed={pressed}
                                      aria-label={letter + ' · ' + label}
                                      title={label}
                                      onClick={() => toggleStatus(row, st, pressed)}
                                    >
                                      {letter}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                            <td className="reg-c-in" data-label={t('ath.checkIn')}>
                              {eff.checkInAt ? fmtTime(eff.checkInAt, l) : '—'}
                            </td>
                            <td className="reg-c-out" data-label={t('ath.checkOut')}>
                              {eff.checkOutAt ? fmtTime(eff.checkOutAt, l) : '—'}
                            </td>
                            <td className="reg-c-source">
                              {source ? <span data-source={source}>{sources[source]}</span> : '—'}
                            </td>
                            <td className="reg-c-note">
                              <button
                                type="button"
                                className="reg-icon"
                                data-filled={!!noteOfRow(row).text}
                                aria-label={t('ath.note') + ' · ' + name}
                                onClick={() => setNoteFor(row.id)}
                              >
                                <MessageSquareMore size={22} aria-hidden />
                              </button>
                            </td>
                            <td className="reg-c-more">
                              <button
                                type="button"
                                className="reg-icon"
                                aria-label={t('ath.editTimesBtn') + ' · ' + name}
                                onClick={() => openTimesModal(row)}
                              >
                                <EllipsisVertical size={22} aria-hidden />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <footer className="register-card register-save">
                <label>
                  <input
                    type="checkbox"
                    checked={selectedIds.length > 0}
                    onChange={(e) => (e.target.checked ? chooseAll(true) : setSelected({}))}
                  />
                  {t('ath.selectedCount', { n: selectedIds.length })}
                </label>
                <span className="reg-state" role="status">
                  {dirtyCount > 0 ? (
                    <>
                      <span className="reg-unsaved">{t('ath.unsavedChanges', { n: dirtyCount })}</span>
                      <button
                        type="button"
                        className="reg-link"
                        data-all="CLEAR"
                        onClick={() => {
                          setDrafts({});
                          setNotes({});
                        }}
                      >
                        {t('ath.resetDrafts')}
                      </button>
                    </>
                  ) : (
                    savedNotice && (
                      <span className="reg-saved">
                        <Check size={18} aria-hidden />
                        {savedNotice}
                      </span>
                    )
                  )}
                </span>
                <label className="reg-notify">
                  <input
                    type="checkbox"
                    checked={globalNotifyParents}
                    onChange={(e) => setGlobalNotifyParents(e.target.checked)}
                  />
                  {t('ath.notifyTimes')}
                </label>
                {canFinalize && (
                  <button
                    type="button"
                    data-submit
                    className="reg-btn"
                    disabled={!ready}
                    onClick={toggleOpenCloseSession}
                  >
                    <CircleCheck size={20} aria-hidden />
                    {t('ath.finalizeShort')}
                  </button>
                )}
                <button
                  type="button"
                  data-save
                  className="reg-btn reg-btn-main"
                  disabled={!canManageSession || !ready || !dirtyCount}
                  onClick={() => void submitSave()}
                >
                  <Save size={20} aria-hidden />
                  {t(saving ? 'ath.savingAttendance' : 'ath.saveAttendance')}
                </button>
              </footer>
            </fieldset>
          )}
        </>
      )}

      {addOpen && (
        <AddToClass
          classId={classId}
          enrolled={roster.map((r) => r.id)}
          onClose={(added) => {
            setAddOpen(false);
            if (added) void loadRoster(sessionId, sessionId ? undefined : classId);
          }}
        />
      )}
      <Dialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={t('ath.bulkUpdate')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setBulkOpen(false)}>
              {t('actions.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              data-bulk-apply
              onClick={() => {
                applyBulk(bulkStatus, true);
                setSelected({});
                setBulkOpen(false);
              }}
            >
              {t('ath.bulkShort')} ({selectedIds.length})
            </button>
          </>
        }
      >
        <Select
          label={t('ath.bulkStatus')}
          value={bulkStatus}
          onChange={(e) => setBulkStatus(e.target.value as typeof bulkStatus)}
          options={[...marks.map(([st]) => st), 'NOT_MARKED'].map((st) => [st, t('attendanceStatus.' + st)])}
        />
      </Dialog>

      <Dialog
        open={!!noteRow}
        onClose={() => setNoteFor('')}
        title={t('ath.note')}
        footer={
          <button type="button" className="btn btn-primary" onClick={() => setNoteFor('')}>
            {t('ath.done')}
          </button>
        }
      >
        {noteRow && (
          <div className="stack">
            <strong>{pick(noteRow, 'fullName', l)}</strong>
            {noteOfRow(noteRow).locked ? (
              <>
                <p>{noteOfRow(noteRow).text || '—'}</p>
                <small className="muted">{t('ath.noteLocked')}</small>
              </>
            ) : (
              <Textarea
                label={t('ath.note')}
                maxLength={500}
                value={noteOfRow(noteRow).text}
                onChange={(e) => setNotes({ ...notes, [noteRow.id]: e.target.value })}
              />
            )}
          </div>
        )}
      </Dialog>

      {/* Per-student Check-In / Check-Out / Times & Correction Note Dialog */}
      <Dialog
        open={!!editStudent}
        onClose={() => setEditStudent(null)}
        title={t('ath.editTimesTitle')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setEditStudent(null)}>
              {t('actions.cancel')}
            </button>
            <button type="button" className="btn btn-primary" onClick={applyTimesModal}>
              {t('actions.save')}
            </button>
          </>
        }
      >
        {editStudent && (
          <div className="stack">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
              <strong>
                {l === 'si' && editStudent.fullNameSi ? editStudent.fullNameSi : editStudent.fullNameEn}
              </strong>
              <span className="muted">{editStudent.studentNo ?? ''}</span>
            </div>
            <div className="reg-quick">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!!effectiveRow(editStudent, drafts[editStudent.id]).checkInAt}
                onClick={() => {
                  stageQuickCheckIn(editStudent);
                  setEditStudent(null);
                }}
              >
                <LogIn size={16} aria-hidden />
                {t('ath.checkInBtn')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={
                  !editStudent.attendance?.checkInAt ||
                  !!effectiveRow(editStudent, drafts[editStudent.id]).checkOutAt
                }
                onClick={() => {
                  stageQuickCheckOut(editStudent);
                  setEditStudent(null);
                }}
              >
                <LogOut size={16} aria-hidden />
                {t('ath.checkOutBtn')}
              </button>
              {editStudent.source && (
                <small className="muted">
                  {sources[editStudent.source]}
                  {editStudent.lastEvent?.recordedBy &&
                    ' · ' + t('ath.recordedByNote', { by: editStudent.lastEvent.recordedBy })}
                </small>
              )}
            </div>
            <Select
              label={t('dt.status')}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as typeof editStatus)}
              options={[
                ['PRESENT', t('attendanceStatus.PRESENT')],
                ['LATE', t('attendanceStatus.LATE')],
                ['ABSENT', t('attendanceStatus.ABSENT')],
                ['EXCUSED', t('attendanceStatus.EXCUSED')],
              ]}
            />
            <Input
              label={t('ath.checkInTime')}
              type="datetime-local"
              value={editIn}
              onChange={(e) => setEditIn(e.target.value)}
            />
            <Input
              label={t('ath.checkOutTime')}
              type="datetime-local"
              value={editOut}
              onChange={(e) => setEditOut(e.target.value)}
            />
            {(() => {
              const dur = calcDuration(fromColomboInput(editIn), fromColomboInput(editOut));
              return dur != null ? (
                <div className="muted" style={{ fontSize: '.86rem' }}>
                  {t('ath.duration')}: <strong>{t('ath.durationMins', { m: dur })}</strong>
                </div>
              ) : null;
            })()}
            <Textarea
              label={t('ath.reason')}
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder={t('ath.reason')}
            />
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '.45rem',
                fontSize: '.88rem',
                cursor: 'pointer',
              }}
            >
              <input type="checkbox" checked={editNotify} onChange={(e) => setEditNotify(e.target.checked)} />
              <span>{t('ath.notifyParentsLabel')}</span>
            </label>
          </div>
        )}
      </Dialog>

      {/* Reason required for cleared records, time corrections and historical check-in/out */}
      <Dialog
        open={!!reasonDialog}
        onClose={() => {
          setReasonDialog(null);
          setReasonText('');
        }}
        title={t('ath.correctionReasonTitle')}
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setReasonDialog(null);
                setReasonText('');
              }}
            >
              {t('actions.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={reasonText.trim().length < 3 || saving}
              onClick={() =>
                void submitSave({ reason: reasonText, finalizeAfterSave: reasonDialog?.finalizeAfterSave })
              }
            >
              {t('ath.applyReason')}
            </button>
          </>
        }
      >
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>
            {t('ath.correctionReasonBody')}
          </p>
          <Textarea
            label={t('ath.reason')}
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            placeholder={t('ath.reasonHint')}
            maxLength={500}
          />
        </div>
      </Dialog>

      {/* Overwrite existing / QR confirmation Dialog */}
      <Dialog
        open={!!overwriteDialog}
        onClose={() => setOverwriteDialog(null)}
        title={t('ath.confirmOverwriteTitle')}
        footer={
          <>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => setOverwriteDialog(null)}
            >
              {t('actions.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={saving || overwriteReason.trim().length < 3}
              onClick={() =>
                void submitSave({
                  confirmOverwriteExisting: true,
                  confirmOverwriteQr: true,
                  reason: overwriteReason,
                  finalizeAfterSave: overwriteDialog?.finalizeAfterSave,
                })
              }
            >
              {t('ath.confirmOverwriteAction')}
            </button>
          </>
        }
      >
        {overwriteDialog && (
          <div className="stack">
            <div style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-start' }}>
              <ShieldAlert size={20} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
              <p style={{ margin: 0 }}>
                {t('ath.confirmOverwriteBody', { total: overwriteDialog.total, qr: overwriteDialog.qr })}
              </p>
            </div>
            <Textarea
              label={t('ath.reason')}
              value={overwriteReason}
              onChange={(e) => setOverwriteReason(e.target.value)}
            />
          </div>
        )}
      </Dialog>
    </div>
  );
}

export default function Page() {
  const t = useT();
  return (
    <PortalShell title={t('ui.n.manualAttendance')} showPageHead={false}>
      <Suspense
        fallback={
          <div className="panel">
            <Users size={18} aria-hidden /> …
          </div>
        }
      >
        <ManualAttendanceInner />
      </Suspense>
    </PortalShell>
  );
}
