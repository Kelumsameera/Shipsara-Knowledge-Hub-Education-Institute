'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Check,
  Clock,
  LogIn,
  LogOut,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ApiError, api, errorMessage } from '@/lib/api';
import { colomboYmd, fmtDate, fmtTime } from '@/lib/format';
import { pick, useLocale, useT } from '@/lib/i18n';
import { PortalShell, can, useMe } from '@/components/Portal';
import { ArtworkImage } from '@/components/ArtworkImage';
import { Dialog, Input, Select, Textarea, useConfirm, useToast } from '@/components/Ui';

type Branch = { id: string; code: string; name: string; nameSi?: string | null };
type ClassItem = { id: string; code: string; nameEn: string; nameSi?: string | null; branchId: string; mode: string };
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
  class: { id: string; code: string; nameEn: string; nameSi?: string | null; branchId: string; mode: string; branch?: Branch | null };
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
  attendance: { status: string; checkInAt?: string | null; checkOutAt?: string | null; updatedAt?: string | null } | null;
  source: 'QR' | 'MANUAL' | 'MIXED' | null;
  hasQrRecord?: boolean;
  durationMinutes?: number | null;
  lastEvent?: { type: string; source: string; deviceTime: string; serverReceivedAt: string; reason?: string | null; recordedBy?: string | null } | null;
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
  return existing?.idempotencyKey ?? (
    globalThis.crypto?.randomUUID?.() ?? `ma-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';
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
    return { status: 'NOT_MARKED', checkInAt: null, checkOutAt: null, durationMinutes: null, reason: draft.reason ?? '', dirty: true };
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
  const [branchId, setBranchId] = useState('');
  const [classId, setClassId] = useState(initialClassId);
  const [sessionId, setSessionId] = useState(initialSessionId);

  const [ctx, setCtx] = useState<{ branches: Branch[]; classes: ClassItem[]; sessions: SessionItem[] } | null>(null);
  const [ctxLoading, setCtxLoading] = useState(true);
  const [ctxError, setCtxError] = useState<string | null>(null);

  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [sessionMeta, setSessionMeta] = useState<SessionItem | null>(null);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [bulkStatus, setBulkStatus] = useState<'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'NOT_MARKED'>('PRESENT');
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

  const loadContext = useCallback(async (d: string, b: string, c: string, preferredSessionId?: string) => {
    setCtxLoading(true);
    setCtxError(null);
    try {
      const sp = new URLSearchParams({ date: d });
      if (b) sp.set('branchId', b);
      if (c) sp.set('classId', c);
      const res = await api<{ branches: Branch[]; classes: ClassItem[]; sessions: SessionItem[] }>(`/attendance/manual/sessions?${sp.toString()}`);
      setCtx(res.data);
      setSessionId((prev) => {
        const want = preferredSessionId ?? prev;
        if (want && res.data.sessions.some((s) => s.id === want)) return want;
        return res.data.sessions[0]?.id ?? '';
      });
    } catch (e) {
      setCtxError(errorMessage(e, t));
    } finally {
      setCtxLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadContext(date, branchId, classId, initialSessionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, branchId, classId]);

  const loadRoster = useCallback(async (sid: string) => {
    if (!sid) {
      setRoster([]);
      setSessionMeta(null);
      return;
    }
    setRosterLoading(true);
    setRosterError(null);
    try {
      const res = await api<RosterRow[]>(`/attendance/sessions/${sid}/roster`);
      setRoster(res.data);
      setSessionMeta(res.meta?.session ?? null);
      setDrafts({});
      setSelected({});
    } catch (e) {
      setRosterError(errorMessage(e, t));
    } finally {
      setRosterLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadRoster(sessionId);
  }, [sessionId, loadRoster]);

  const activeSession = useMemo(
    () => ctx?.sessions.find((s) => s.id === sessionId) ?? sessionMeta,
    [ctx?.sessions, sessionId, sessionMeta],
  );

  const isHistoricalSession = useMemo(() => {
    if (!activeSession) return false;
    return Date.now() - new Date(activeSession.endsAt).getTime() > 2 * 60 * 60 * 1000;
  }, [activeSession]);

  useEffect(() => {
    setGlobalNotifyParents(!isHistoricalSession);
  }, [sessionId, isHistoricalSession]);

  const guardUnsaved = async () => {
    if (dirtyCount === 0) return true;
    return ask(t('ath.unsavedLeaveWarning'), false);
  };

  const changeBranch = async (val: string) => {
    if (!(await guardUnsaved())) return;
    setBranchId(val);
    setClassId('');
    setSessionId('');
  };

  const changeClass = async (val: string) => {
    if (!(await guardUnsaved())) return;
    setClassId(val);
    setSessionId('');
  };

  const changeDate = async (val: string) => {
    if (!(await guardUnsaved())) return;
    setDate(val);
    setSessionId('');
  };

  const changeSession = async (val: string) => {
    if (!(await guardUnsaved())) return;
    setSessionId(val);
  };

  const filteredClasses = useMemo(() => {
    const all = ctx?.classes ?? [];
    return branchId ? all.filter((c) => c.branchId === branchId) : all;
  }, [ctx?.classes, branchId]);

  const filteredRoster = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((r) => {
      const eff = effectiveRow(r, drafts[r.id]);
      if (q) {
        const hay = `${r.fullNameEn} ${r.fullNameSi ?? ''} ${r.preferredName ?? ''} ${r.studentNo ?? ''}`.toLowerCase();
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

  const stageStatus = (row: RosterRow, target: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED' | 'NOT_MARKED') => {
    const savedStatus = row.attendance?.status ?? 'NOT_MARKED';
    setDrafts((prev) => {
      const next = { ...prev };
      const existingDraft = prev[row.id];
      if (target === savedStatus && existingDraft?.action === 'MARK_STATUS') {
        delete next[row.id];
        return next;
      }
      if (target === 'NOT_MARKED') {
        if (savedStatus === 'NOT_MARKED') delete next[row.id];
        else next[row.id] = {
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

  const stageQuickCheckIn = (row: RosterRow) => {
    const nowIso = new Date().toISOString();
    const isLateNow = activeSession ? Date.now() > new Date(activeSession.startsAt).getTime() + 10 * 60_000 : false;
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

  const applyBulk = (targetStatus: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'NOT_MARKED', useSelectionOnly: boolean) => {
    const targets = useSelectionOnly && selectedIds.length > 0
      ? roster.filter((r) => selected[r.id])
      : filteredRoster;
    if (!targets.length) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of targets) {
        const savedStatus = row.attendance?.status ?? 'NOT_MARKED';
        const existing = prev[row.id];
        if (targetStatus === 'NOT_MARKED') {
          if (savedStatus === 'NOT_MARKED') delete next[row.id];
          else next[row.id] = {
            studentId: row.id,
            idempotencyKey: draftKey(existing),
            action: 'CLEAR',
            reason: existing?.reason,
          };
        } else if (targetStatus === savedStatus && existing?.action === 'MARK_STATUS') {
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
    const baseStatus = (['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].includes(eff.status)
      ? eff.status
      : eff.status === 'CHECKED_IN' || eff.status === 'CHECKED_OUT'
        ? 'PRESENT'
        : 'PRESENT') as 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
    setEditStudent(row);
    setEditStatus(baseStatus);
    setEditIn(toColomboInput(eff.checkInAt));
    setEditOut(toColomboInput(eff.checkOutAt));
    setEditReason(drafts[row.id]?.reason ?? '');
    setEditNotify(drafts[row.id]?.notifyParents ?? !isHistoricalSession);
  };

  const applyTimesModal = () => {
    if (!editStudent) return;
    const inIso = fromColomboInput(editIn);
    const outIso = fromColomboInput(editOut);
    const hasTimes = !!inIso || !!outIso;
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
    setEditStudent(null);
  };

  const submitSave = async (opts?: { confirmOverwriteQr?: boolean; confirmOverwriteExisting?: boolean; reason?: string; finalizeAfterSave?: boolean }) => {
    if (!sessionId) return;
    if (dirtyList.length === 0 && !opts?.finalizeAfterSave) return;
    const providedReason = opts?.reason?.trim() ?? '';
    const needsReason = dirtyList.some((d) => {
      if (providedReason.length >= 3) return false;
      if (d.action === 'CLEAR' || d.action === 'EDIT_TIMES') return !d.reason || d.reason.trim().length < 3;
      return (!activeSession?.attendanceOpen || isHistoricalSession)
        && ['CHECK_IN', 'CHECK_OUT'].includes(d.action)
        && (!d.reason || d.reason.trim().length < 3);
    });
    if (needsReason) {
      setReasonDialog({ finalizeAfterSave: !!opts?.finalizeAfterSave });
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ updated: number; finalized: boolean }>(`/attendance/sessions/${sessionId}/manual`, {
        method: 'POST',
        body: {
          entries: dirtyList.map((d) => ({
            studentId: d.studentId,
            idempotencyKey: d.idempotencyKey,
            action: d.action,
            status: d.status,
            checkInAt: d.action === 'MARK_STATUS' || d.action === 'CLEAR' ? undefined : d.checkInAt,
            checkOutAt: d.action === 'MARK_STATUS' || d.action === 'CLEAR' ? undefined : d.checkOutAt,
            reason: d.reason ?? (providedReason || undefined),
            confirmOverwriteQr: !!opts?.confirmOverwriteQr,
            confirmOverwriteExisting: !!opts?.confirmOverwriteExisting,
            notifyParents: ['MARK_STATUS', 'CHECK_IN', 'CHECK_OUT', 'EDIT_TIMES'].includes(d.action)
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
      toast(true, res.data.finalized ? t('ath.finalizedSaved') : t('ath.savedCount', { n: res.data.updated }));
      await loadRoster(sessionId);
      await loadContext(date, branchId, classId, sessionId);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && (e.code === 'QR_OVERWRITE_CONFIRM_REQUIRED' || e.code === 'OVERWRITE_CONFIRM_REQUIRED')) {
        const det = (e.details ?? {}) as { total?: number; qrCount?: number; studentIds?: string[] };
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
      if (!(await ask(t('ath.finalizeConfirm'), true))) return;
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
        await loadRoster(activeSession.id);
      } catch (e) {
        toast(false, errorMessage(e, t));
      } finally {
        setSaving(false);
      }
    }
  };

  const canManageSession = can(me, 'attendance.scan') || can(me, 'attendance.correct');

  return (
    <div className="ma-shell">
      {confirmNode}

      {/* Top selectors */}
      <section className="panel stack">
        <div className="ma-selectors">
          <Select
            label={t('ath.selectBranch')}
            value={branchId}
            onChange={(e) => void changeBranch(e.target.value)}
            options={[
              ['', t('ath.allBranches')],
              ...(ctx?.branches ?? []).map((b): [string, string] => [b.id, l === 'si' && b.nameSi ? b.nameSi : b.name]),
            ]}
          />
          <Select
            label={t('ath.selectClass')}
            value={classId}
            onChange={(e) => void changeClass(e.target.value)}
            options={[
              ['', t('ath.allClasses')],
              ...filteredClasses.map((c): [string, string] => [c.id, `${c.code} · ${pick(c, 'name', l)}`]),
            ]}
          />
          <Input
            label={t('ath.selectDate')}
            type="date"
            value={date}
            onChange={(e) => void changeDate(e.target.value)}
          />
          <Select
            label={t('ath.selectSession')}
            value={sessionId}
            onChange={(e) => void changeSession(e.target.value)}
            options={
              (ctx?.sessions ?? []).length
                ? (ctx?.sessions ?? []).map((s): [string, string] => [
                  s.id,
                  `${s.class.code} · ${fmtTime(s.startsAt, l)}–${fmtTime(s.endsAt, l)} (${s.counts.present + s.counts.late}/${s.counts.enrolled})`,
                ])
                : [['', t('ath.noSessionsForDate')]]
            }
          />
        </div>

        {ctxError && <div className="err">{ctxError}</div>}

        {activeSession && (
          <div className="ma-session-bar">
            <div style={{ display: 'grid', gap: '.2rem' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.45rem', alignItems: 'center' }}>
                <strong>{activeSession.class.code} · {pick(activeSession.class, 'name', l)}</strong>
                <span className={`chip ${activeSession.attendanceOpen ? 'chip-ok' : ''}`}>
                  {activeSession.attendanceOpen ? t('tt.attOpen') : t('tt.attClosedState')}
                </span>
                {activeSession.classroom?.name && <span className="chip">{activeSession.classroom.name}</span>}
              </div>
              <span className="muted" style={{ fontSize: '.86rem' }}>
                {fmtDate(activeSession.startsAt, l)} · {fmtTime(activeSession.startsAt, l)} – {fmtTime(activeSession.endsAt, l)}
                {' · '}
                {isHistoricalSession ? t('ath.historicalNotifyHint') : t('ath.liveNotifyHint')}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.84rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={globalNotifyParents}
                  onChange={(e) => setGlobalNotifyParents(e.target.checked)}
                />
                <span>{t('ath.notifyParentsLabel')}</span>
              </label>
              {canManageSession && (
                <button
                  type="button"
                  className={`btn ${activeSession.attendanceOpen ? 'btn-ghost' : 'btn-primary'}`}
                  disabled={saving}
                  onClick={() => void toggleOpenCloseSession()}
                >
                  {activeSession.attendanceOpen ? t('ath.finalizeSessionBtn') : t('ath.openSessionBtn')}
                </button>
              )}
              <Link className="btn btn-ghost" href="/admin/attendance/reports">{t('ui.n.attendanceReports')}</Link>
            </div>
          </div>
        )}
      </section>

      {!ctxLoading && !(ctx?.sessions.length) && (
        <section className="panel">
          <p className="muted" style={{ margin: 0 }}>{t('ath.noSessionsForDate')}</p>
        </section>
      )}

      {sessionId && (
        <>
          {/* Live KPI Strip */}
          <section className="ma-kpis" aria-live="polite">
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.enrolled')}</span><span className="ma-kpi-val">{counts.enrolled}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.PRESENT')}</span><span className="ma-kpi-val" style={{ color: '#16a34a' }}>{counts.present}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.LATE')}</span><span className="ma-kpi-val" style={{ color: '#d97706' }}>{counts.late}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.ABSENT')}</span><span className="ma-kpi-val" style={{ color: '#dc2626' }}>{counts.absent}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('attendanceStatus.EXCUSED')}</span><span className="ma-kpi-val" style={{ color: 'var(--brand)' }}>{counts.excused}</span></div>
            <div className="ma-kpi"><span className="ma-kpi-label">{t('ath.notMarked')}</span><span className="ma-kpi-val">{counts.notMarked}</span></div>
          </section>

          {/* Search, filters & bulk controls */}
          <section className="panel stack">
            <div className="ma-toolbar">
              <div className="ma-search-row">
                <div style={{ position: 'relative', flex: '1 1 220px' }}>
                  <Search size={16} style={{ position: 'absolute', left: '.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-2)' }} aria-hidden />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('ath.searchStudents')}
                    aria-label={t('ath.searchStudents')}
                    style={{ width: '100%', paddingLeft: '2.2rem' }}
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label={t('ath.filterStatus')}
                >
                  <option value="ALL">{t('ath.filterStatus')}: {t('dt.all')}</option>
                  <option value="NOT_MARKED">{t('attendanceStatus.NOT_MARKED')}</option>
                  <option value="PRESENT_GROUP">{t('attendanceStatus.PRESENT')}</option>
                  <option value="LATE">{t('attendanceStatus.LATE')}</option>
                  <option value="ABSENT">{t('attendanceStatus.ABSENT')}</option>
                  <option value="EXCUSED">{t('attendanceStatus.EXCUSED')}</option>
                </select>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  aria-label={t('ath.source')}
                >
                  <option value="ALL">{t('ath.source')}: {t('dt.all')}</option>
                  <option value="QR">{t('ath.sourceQr')}</option>
                  <option value="MANUAL">{t('ath.sourceManual')}</option>
                  <option value="MIXED">{t('ath.sourceMixed')}</option>
                </select>
                {(search || statusFilter !== 'ALL' || sourceFilter !== 'ALL') && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setStatusFilter('ALL'); setSourceFilter('ALL'); }}>
                    <X size={14} aria-hidden />{t('dt.clear')}
                  </button>
                )}
              </div>

              <div className="ma-bulk-row">
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.86rem', fontWeight: 600, cursor: 'pointer', marginRight: '.25rem' }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={(e) => {
                      const next = { ...selected };
                      for (const r of filteredRoster) next[r.id] = e.target.checked;
                      setSelected(next);
                    }}
                  />
                  <span>{t('ath.selectMultiple')}</span>
                  {selectedIds.length > 0 && <span className="chip">{t('ath.selectedCount', { n: selectedIds.length })}</span>}
                </label>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyBulk('PRESENT', true)}>
                  <UserCheck size={14} aria-hidden />{t('ath.markAllPresent')}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyBulk('ABSENT', true)}>
                  {t('ath.markAllAbsent')}
                </button>
                <div style={{ display: 'inline-flex', gap: '.35rem', alignItems: 'center' }}>
                  <select
                    aria-label={t('ath.bulkStatus')}
                    value={bulkStatus}
                    onChange={(e) => setBulkStatus(e.target.value as any)}
                  >
                    <option value="PRESENT">{t('attendanceStatus.PRESENT')}</option>
                    <option value="LATE">{t('attendanceStatus.LATE')}</option>
                    <option value="ABSENT">{t('attendanceStatus.ABSENT')}</option>
                    <option value="EXCUSED">{t('attendanceStatus.EXCUSED')}</option>
                    <option value="NOT_MARKED">{t('attendanceStatus.NOT_MARKED')}</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={selectedIds.length === 0}
                    onClick={() => applyBulk(bulkStatus, true)}
                  >
                    <Sparkles size={14} aria-hidden />{t('ath.bulkUpdate')}
                  </button>
                </div>
              </div>
            </div>

            {rosterError && <div className="err">{rosterError}</div>}
            {rosterLoading && <p className="muted">{t('ath.savingAttendance')}</p>}

            {/* Student list */}
            {!rosterLoading && (
              <div className="ma-list">
                {filteredRoster.length === 0 && (
                  <p className="muted" style={{ margin: '.5rem 0' }}>{t('ath.noSessionsForDate').replace('sessions', 'students')}</p>
                )}
                {filteredRoster.map((row) => {
                  const eff = effectiveRow(row, drafts[row.id]);
                  const displayName = l === 'si' && row.fullNameSi ? row.fullNameSi : row.fullNameEn;
                  const initials = initialsOf(row.fullNameEn);
                  const isPresentActive = ATTENDED.has(eff.status);
                  const sourceLabel = row.source === 'QR'
                    ? t('ath.sourceQr')
                    : row.source === 'MIXED'
                      ? t('ath.sourceMixed')
                      : row.source === 'MANUAL'
                        ? t('ath.sourceManual')
                        : null;

                  return (
                    <article
                      key={row.id}
                      className={`ma-row${eff.dirty ? ' is-dirty' : ''}${selected[row.id] ? ' is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={!!selected[row.id]}
                        aria-label={displayName}
                        onChange={(e) => setSelected((prev) => ({ ...prev, [row.id]: e.target.checked }))}
                        style={{ width: 18, height: 18 }}
                      />

                      <div className="ma-student">
                        <div className="ma-avatar">
                          {row.hasPhoto && row.photoUrl ? (
                            <ArtworkImage
                              src={row.photoUrl}
                              alt={displayName}
                              unavailableLabel={initials}
                              fit="cover"
                              variant="photo"
                              style={{ width: 46, height: 46 }}
                            />
                          ) : (
                            <span aria-hidden>{initials}</span>
                          )}
                        </div>
                        <div className="ma-student-meta">
                          <span className="ma-student-name" title={displayName}>{displayName}</span>
                          <div className="ma-badges">
                            <span className="muted">{row.studentNo ?? '—'}</span>
                            <span className="chip">{t(`attendanceStatus.${eff.status}`)}</span>
                            {sourceLabel && (
                              <span className={`chip ${row.source === 'QR' ? 'chip-ok' : ''}`}>
                                {sourceLabel}
                              </span>
                            )}
                            {eff.checkInAt && (
                              <span className="muted">
                                {fmtTime(eff.checkInAt, l)}
                                {eff.checkOutAt ? ` – ${fmtTime(eff.checkOutAt, l)}` : ''}
                                {typeof eff.durationMinutes === 'number' ? ` (${t('ath.durationMins', { m: eff.durationMinutes })})` : ''}
                              </span>
                            )}
                            {row.lastEvent?.recordedBy && (
                              <span className="muted">{t('ath.recordedByNote', { by: row.lastEvent.recordedBy })}</span>
                            )}
                            {eff.reason && <span className="muted">“{eff.reason}”</span>}
                          </div>
                        </div>
                      </div>

                      <div className="ma-status-group" role="group" aria-label={displayName}>
                        <button
                          type="button"
                          className="ma-status-btn"
                          data-status="PRESENT"
                          data-active={String(isPresentActive)}
                          onClick={() => stageStatus(row, 'PRESENT')}
                        >
                          <Check size={14} aria-hidden />{t('attendanceStatus.PRESENT')}
                        </button>
                        <button
                          type="button"
                          className="ma-status-btn"
                          data-status="LATE"
                          data-active={String(eff.status === 'LATE')}
                          onClick={() => stageStatus(row, 'LATE')}
                        >
                          <Clock size={14} aria-hidden />{t('attendanceStatus.LATE')}
                        </button>
                        <button
                          type="button"
                          className="ma-status-btn"
                          data-status="ABSENT"
                          data-active={String(eff.status === 'ABSENT')}
                          onClick={() => stageStatus(row, 'ABSENT')}
                        >
                          {t('attendanceStatus.ABSENT')}
                        </button>
                        <button
                          type="button"
                          className="ma-status-btn"
                          data-status="EXCUSED"
                          data-active={String(eff.status === 'EXCUSED')}
                          onClick={() => stageStatus(row, 'EXCUSED')}
                        >
                          {t('attendanceStatus.EXCUSED')}
                        </button>
                        <button
                          type="button"
                          className="ma-status-btn"
                          data-status="NOT_MARKED"
                          data-active={String(eff.status === 'NOT_MARKED')}
                          onClick={() => stageStatus(row, 'NOT_MARKED')}
                        >
                          {t('attendanceStatus.NOT_MARKED')}
                        </button>
                      </div>

                      <div className="ma-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => stageQuickCheckIn(row)}
                          title={t('ath.checkInBtn')}
                        >
                          <LogIn size={14} aria-hidden />{t('ath.checkInBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => stageQuickCheckOut(row)}
                          title={t('ath.checkOutBtn')}
                        >
                          <LogOut size={14} aria-hidden />{t('ath.checkOutBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openTimesModal(row)}
                        >
                          {t('ath.editTimesBtn')}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Sticky mobile & desktop save bar */}
      {sessionId && dirtyCount > 0 && (
        <div className="ma-sticky-save" role="region" aria-live="polite">
          <div>
            <strong>{t('ath.unsavedChanges', { n: dirtyCount })}</strong>
            <div className="muted" style={{ fontSize: '.82rem' }}>
              {activeSession ? `${activeSession.class.code} · ${fmtDate(activeSession.startsAt, l)}` : ''}
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
            <button type="button" className="btn btn-ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.35)' }} disabled={saving} onClick={() => setDrafts({})}>
              {t('ath.discardChanges')}
            </button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void submitSave()}>
              <Save size={16} aria-hidden />{saving ? t('ath.savingAttendance') : t('ath.saveAttendance')}
            </button>
          </div>
        </div>
      )}

      {/* Per-student Check-In / Check-Out / Times & Correction Note Dialog */}
      <Dialog
        open={!!editStudent}
        onClose={() => setEditStudent(null)}
        title={t('ath.editTimesTitle')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setEditStudent(null)}>{t('actions.cancel')}</button>
            <button type="button" className="btn btn-primary" onClick={applyTimesModal}>{t('actions.save')}</button>
          </>
        }
      >
        {editStudent && (
          <div className="stack">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
              <strong>{l === 'si' && editStudent.fullNameSi ? editStudent.fullNameSi : editStudent.fullNameEn}</strong>
              <span className="muted">{editStudent.studentNo ?? ''}</span>
            </div>
            <Select
              label={t('dt.status')}
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as any)}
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
            <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.88rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={editNotify} onChange={(e) => setEditNotify(e.target.checked)} />
              <span>{t('ath.notifyParentsLabel')}</span>
            </label>
          </div>
        )}
      </Dialog>

      {/* Reason required for cleared records, time corrections and historical check-in/out */}
      <Dialog
        open={!!reasonDialog}
        onClose={() => { setReasonDialog(null); setReasonText(''); }}
        title={t('ath.correctionReasonTitle')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => { setReasonDialog(null); setReasonText(''); }}>
              {t('actions.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={reasonText.trim().length < 3 || saving}
              onClick={() => void submitSave({ reason: reasonText, finalizeAfterSave: reasonDialog?.finalizeAfterSave })}
            >
              {t('ath.applyReason')}
            </button>
          </>
        }
      >
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>{t('ath.correctionReasonBody')}</p>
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
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setOverwriteDialog(null)}>{t('actions.cancel')}</button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={saving || overwriteReason.trim().length < 3}
              onClick={() => void submitSave({
                confirmOverwriteExisting: true,
                confirmOverwriteQr: true,
                reason: overwriteReason,
                finalizeAfterSave: overwriteDialog?.finalizeAfterSave,
              })}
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
              <p style={{ margin: 0 }}>{t('ath.confirmOverwriteBody', { total: overwriteDialog.total, qr: overwriteDialog.qr })}</p>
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
    <PortalShell title={t('ui.n.manualAttendance')} subtitle={t('ath.manualSubtitle')}>
      <Suspense fallback={<div className="panel"><Users size={18} aria-hidden /> …</div>}>
        <ManualAttendanceInner />
      </Suspense>
    </PortalShell>
  );
}
