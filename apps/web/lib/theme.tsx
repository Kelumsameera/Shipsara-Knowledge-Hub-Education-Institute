'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { DEFAULT_PREFS, PREF_COOKIE, encodePrefs, htmlAttrs, type Prefs } from './prefs';

type Ctx = { prefs: Prefs; update: (p: Partial<Prefs>) => void; reset: () => Promise<void>; syncFromAccount: () => Promise<void>; saving: boolean; savedAt: number | null };
const PrefCtx = createContext<Ctx | null>(null);

/** Apply preferences to <html> immediately (live preview) and refresh the render cache cookie. */
function apply(p: Prefs) {
  const el = document.documentElement;
  for (const [k, v] of Object.entries(htmlAttrs(p))) {
    if (k === 'style') el.setAttribute('style', String(v)); else if (v === undefined) el.removeAttribute(k); else el.setAttribute(k, String(v));
  }
  document.cookie = `${PREF_COOKIE}=${encodePrefs(p)}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Account preferences are the source of truth (GET/PUT /me/preferences, synced across devices);
 * the cookie only lets the server render the right theme on first paint.
 */
export function PrefsProvider({ initial, children }: { initial: Prefs; children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(initial);
  const [saving, setSaving] = useState(false); const [savedAt, setSavedAt] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<Prefs>>({});

  const update = useCallback((p: Partial<Prefs>) => {
    setPrefs((cur) => { const next = { ...cur, ...p }; apply(next); return next; });
    pending.current = { ...pending.current, ...p };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const body = pending.current; pending.current = {};
      setSaving(true);
      try { await api('/me/preferences', { method: 'PUT', body }); setSavedAt(Date.now()); } catch { /* signed out or offline: cookie still holds the preview */ }
      setSaving(false);
    }, 500);
  }, []);

  const syncFromAccount = useCallback(async () => {
    try { const r = await api<Prefs>('/me/preferences'); const next = { ...DEFAULT_PREFS, ...r.data }; setPrefs(next); apply(next); } catch { /* not signed in */ }
  }, []);

  const reset = useCallback(async () => {
    const r = await api<Prefs>('/me/preferences/reset', { method: 'PUT' });
    const next = { ...DEFAULT_PREFS, ...r.data }; setPrefs(next); apply(next); setSavedAt(Date.now());
  }, []);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return <PrefCtx.Provider value={{ prefs, update, reset, syncFromAccount, saving, savedAt }}>{children}</PrefCtx.Provider>;
}
export function usePrefs() {
  const c = useContext(PrefCtx);
  if (!c) throw new Error('usePrefs outside PrefsProvider');
  return c;
}
