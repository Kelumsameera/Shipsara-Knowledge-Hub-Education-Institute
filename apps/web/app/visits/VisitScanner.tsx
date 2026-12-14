'use client';
import { useEffect, useRef, useState } from 'react';
import { api, errorMessage, fetchPrivateBlob } from '@/lib/api';
import { decodeFrame } from '@/lib/decodeQr';
import { useLocale, useT, pick } from '@/lib/i18n';
import { fmtTime } from '@/lib/format';
import { useVisits, type Purpose, type Visit } from '@/components/VisitHistory';

type Match = { studentNo: string; fullNameEn: string; fullNameSi: string | null };
type Lookup = {
  student: Match & { id: string; branchId: string; photoUrl: string | null };
  presence: Visit | null;
  sessions: { id: string; startsAt: string; class: { nameEn: string; nameSi: string } }[];
};
type Action = 'CHECK_IN' | 'CHECK_OUT' | 'CHANGE_TYPE';
type Result = { status: string; at: string; checkOutAllowedAt?: string };

/** Purpose and place of this desk, kept on the device so staff do not choose them again every time. */
const DESK = 'skh_visit_desk';
const desk = (): { purpose?: string; location?: string } => {
  try {
    return JSON.parse(localStorage.getItem(DESK) ?? '{}');
  } catch {
    return {};
  }
};

/** Reads cards until it is closed. `onCode` decides whether the camera stays on for the next card. */
function Camera({ onCode, stop }: { onCode: (code: string) => void; stop: () => void }) {
  const ref = useRef<HTMLVideoElement>(null),
    t = useT();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = ref.current!;
    let stream: MediaStream | undefined,
      closed = false;
    function release() {
      closed = true;
      stream?.getTracks().forEach((track) => track.stop());
    }
    function hide() {
      if (document.hidden) {
        release();
        stop();
      }
    }
    document.addEventListener('visibilitychange', hide);
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (closed) {
          release();
          return;
        }
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement('canvas');
        while (!closed) {
          if (video.readyState >= 2) {
            const code = await decodeFrame(video, video.videoWidth, video.videoHeight, canvas, null);
            if (code && !closed) onCode(code);
          }
          await new Promise((r) => setTimeout(r, 200));
        }
      } catch {
        if (!closed) setFailed(true);
        release();
      }
    }
    void start();
    return () => {
      release();
      document.removeEventListener('visibilitychange', hide);
    };
  }, [onCode, stop]);
  return failed ? (
    <p role="alert">{t('web.cameraDenied')}</p>
  ) : (
    <video ref={ref} autoPlay playsInline muted className="scan-video" />
  );
}

function Photo({ path }: { path: string }) {
  const [src, set] = useState('');
  useEffect(() => {
    let stopped = false,
      url = '';
    void fetchPrivateBlob(path)
      .then((blob) => {
        if (!stopped) {
          url = URL.createObjectURL(blob);
          set(url);
        }
      })
      .catch(() => set(''));
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return src ? (
    <img width="86" height="100" alt="" src={src} style={{ objectFit: 'cover', borderRadius: 8 }} />
  ) : null;
}

export function VisitScanner({ types }: { types: Purpose[] }) {
  const t = useT(),
    l = useLocale();
  const branches = useVisits<{ id: string; name: string; nameSi: string | null }[]>('/visits/branches');
  const [purpose, setPurpose] = useState(() => {
      const asked = new URLSearchParams(window.location.search).get('purpose');
      return types.find((p) => (asked ? p.code === asked : p.id === desk().purpose))?.id ?? '';
    }),
    [location, setLocation] = useState(() => desk().location ?? ''),
    [query, setQuery] = useState(''),
    [reason, setReason] = useState('');
  const [fast, setFast] = useState(false),
    [camera, setCamera] = useState(false),
    [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]),
    [selected, setSelected] = useState<Lookup | null>(null),
    [qr, setQr] = useState('');
  const [message, setMessage] = useState(''),
    [err, setErr] = useState('');
  const locked = useRef(false),
    last = useRef({ code: '', time: 0 });
  useEffect(() => {
    try {
      localStorage.setItem(DESK, JSON.stringify({ purpose, location }));
    } catch {}
  }, [purpose, location]);
  async function run(fn: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setErr('');
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setErr(errorMessage(e, t));
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }
  async function record(person: Lookup, code: string, action: Action) {
    const { data } = await api<Result>(code ? '/visits/scan' : '/visits/manual', {
      method: 'POST',
      body: {
        ...(code ? { qr: code } : { studentId: person.student.id, reason }),
        action,
        location: location.trim() || undefined,
        visitTypeId: action === 'CHECK_OUT' ? undefined : purpose,
        idempotencyKey: crypto.randomUUID(),
      },
    });
    setMessage(
      [
        pick(person.student, 'fullName', l),
        t('visits.' + (data.status === 'RECORDED' ? action : data.status)),
        fmtTime(data.checkOutAllowedAt ?? data.at, l),
      ].join(' · '),
    );
    if (data.status !== 'TOO_SOON') {
      setSelected(null);
      setReason('');
      setQr('');
    }
  }
  function identify(value: string, byId = false) {
    const key = value.trim(),
      isQr = /^(D1|C1)\./.test(key);
    if (!key) return;
    const quick = isQr && fast && !!purpose && !!location.trim();
    void run(async () => {
      setSelected(null);
      setMatches([]);
      if (!quick) setCamera(false);
      setQr('');
      setReason('');
      setQuery('');
      if (!isQr && !byId) {
        const rows = (await api<Match[]>('/visits/search?q=' + encodeURIComponent(key))).data;
        setMatches(rows);
        if (!rows.length) setMessage(t('visits.none'));
        return;
      }
      const person = (
        await api<Lookup>('/visits/lookup', { method: 'POST', body: isQr ? { qr: key } : { studentNo: key } })
      ).data;
      setSelected(person);
      setQr(isQr ? key : '');
      // The server refuses a departure before the minimum stay, so a card shown twice is not a departure.
      if (quick) {
        await record(person, key, person.presence ? 'CHECK_OUT' : 'CHECK_IN');
        setSelected(null);
      }
    });
  }
  const handler = useRef(identify);
  handler.current = identify;
  const onCode = useRef((code: string) => {
    // A card still held in front of the camera is one scan.
    const again = last.current.code === code && Date.now() - last.current.time < 5000;
    if (again) last.current.time = Date.now();
    if (again || locked.current) return;
    last.current = { code, time: Date.now() };
    handler.current(code);
  }).current;
  const stop = useRef(() => setCamera(false)).current;
  const ready = !!purpose && !!location.trim(),
    manualOk = !!qr || reason.trim().length >= 3;
  return (
    <div className="panel stack">
      <div className="visit-fields">
        <label>
          {t('visits.purpose')}
          <select aria-label={t('visits.purpose')} value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">—</option>
            {types.map((p) => (
              <option key={p.id} value={p.id}>
                {pick(p, 'name', l)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('visits.location')}
          <input maxLength={120} value={location} onChange={(e) => setLocation(e.target.value)} />
        </label>
      </div>
      <label>
        <input
          type="checkbox"
          disabled={!ready}
          checked={fast && ready}
          onChange={(e) => setFast(e.target.checked)}
        />{' '}
        {t('visits.fast')}
      </label>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          identify(query);
        }}
      >
        <input
          aria-label={t('visits.search')}
          placeholder={t('visits.search')}
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={busy}
          style={{ flex: '1 1 16rem', minWidth: 0 }}
        />
        <button className="btn btn-primary" disabled={busy || query.trim().length < 2}>
          {t('visits.find')}
        </button>
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setCamera(!camera)}>
          {t(camera ? 'web.cameraStop' : 'web.cameraStart')}
        </button>
      </form>
      {camera && <Camera onCode={onCode} stop={stop} />}
      {matches.map((s) => (
        <button className="btn btn-ghost" key={s.studentNo} onClick={() => identify(s.studentNo, true)}>
          {pick(s, 'fullName', l)} · {s.studentNo}
        </button>
      ))}
      {message && (
        <strong className="visit-said" role="status">
          {message}
        </strong>
      )}
      {err && (
        <p className="alert alert-bad" role="alert">
          {err}
        </p>
      )}
      {selected && (
        <div className="stack visit-ticket">
          <div className="row">
            {selected.student.photoUrl && <Photo key={selected.student.id} path={selected.student.photoUrl} />}
            <div>
              <h2>{pick(selected.student, 'fullName', l)}</h2>
              <p>
                {t('visits.branch')} · {branches.data?.find((b) => b.id === selected.student.branchId)?.name}
              </p>
              {selected.student.studentNo} ·{' '}
              {selected.presence
                ? [
                    t('visits.inside'),
                    pick(selected.presence.visitType, 'name', l),
                    fmtTime(selected.presence.checkedInAt, l),
                  ].join(' · ')
                : t('visits.outside')}
            </div>
          </div>
          <div>
            {t('visits.today')} ·{' '}
            {selected.sessions.map((s) => fmtTime(s.startsAt, l) + ' ' + pick(s.class, 'name', l)).join(', ') ||
              '—'}
          </div>
          {!qr && (
            <label>
              {t('visits.reason')}
              <input required value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          )}
          <div className="row">
            {selected.presence && (
              <button
                className="btn btn-primary"
                disabled={busy || !manualOk}
                onClick={() => run(() => record(selected, qr, 'CHECK_OUT'))}
              >
                {t('visits.out')}
              </button>
            )}
            <button
              className={'btn ' + (selected.presence ? 'btn-ghost' : 'btn-primary')}
              disabled={busy || !manualOk || !ready}
              onClick={() => run(() => record(selected, qr, selected.presence ? 'CHANGE_TYPE' : 'CHECK_IN'))}
            >
              {t(selected.presence ? 'visits.change' : 'visits.in')}
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setSelected(null);
                setQr('');
              }}
            >
              {t('visits.cancel')}
            </button>
          </div>
        </div>
      )}
      <small>{t('visits.visitOnly')}</small>
    </div>
  );
}
