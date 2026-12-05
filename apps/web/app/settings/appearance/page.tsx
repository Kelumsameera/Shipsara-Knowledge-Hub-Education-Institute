'use client';
import { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/theme';
import { THEMES, type Theme } from '@/lib/prefs';
import { api, errorMessage } from '@/lib/api';
import { SettingsShell } from '@/components/Settings';
import { useMe, can } from '@/components/Portal';

// Swatches for the preview cards: [background, surface, sidebar, primary].
const SWATCH: Record<Theme, [string, string, string, string]> = {
  light: ['#F7F8FC', '#FFFFFF', '#310D70', '#512DA8'], dark: ['#101116', '#1C1D26', '#15161D', '#A78BFA'],
  system: ['linear-gradient(90deg,#F7F8FC 50%,#101116 50%)', '#FFFFFF', '#310D70', '#512DA8'],
  royal: ['#F5F0FF', '#FFFFFF', '#310D70', '#7842D6'], midnight: ['#0B1220', '#152238', '#0F192A', '#60A5FA'],
  emerald: ['#F0F7F4', '#FFFFFF', '#064E3B', '#059669'], graphite: ['#EBEDF0', '#FFFFFF', '#24262C', '#52525B'],
};
const PRESET_ACCENTS = ['#512DA8', '#7842D6', '#D4AF37', '#059669', '#2563EB', '#DB2777', '#EA580C'];

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>;
}
function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <label className="switch"><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} /><span /></label>;
}
function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <div className="opt-row"><div className="lb"><b>{title}</b>{hint && <small>{hint}</small>}</div>{children}</div>;
}

function Appearance() {
  const t = useT(); const me = useMe(); const { prefs, update, reset, saving, savedAt } = usePrefs();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function setDefault() {
    setMsg(null);
    try { await api('/admin/ui-defaults', { method: 'PUT', body: prefs }); setMsg({ ok: true, text: t('ui.a.defaultSaved') }); }
    catch (e) { setMsg({ ok: false, text: errorMessage(e, t) }); }
  }
  return (<>
    <p role="status" aria-live="polite" className="muted" style={{ margin: 0, fontSize: '.85rem', minHeight: '1.2em' }}>{saving ? t('ui.a.saving') : savedAt ? <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}><Check size={14} aria-hidden />{t('ui.a.saved')}</span> : null}</p>

    <section className="card" aria-labelledby="h-theme">
      <div className="card-h"><h2 id="h-theme">{t('ui.a.theme')}</h2></div>
      <div className="theme-grid">
        {THEMES.map((th) => { const [bg, card, sb, pr] = SWATCH[th]; return (
          <button key={th} type="button" className="theme-card" aria-pressed={prefs.theme === th} onClick={() => update({ theme: th })}>
            <div className="pv" style={{ background: bg }} aria-hidden>
              <i style={{ background: sb }} />
              <div className="main"><b style={{ background: card, width: '80%' }} /><b style={{ background: pr, width: '45%' }} /><b style={{ background: card, width: '65%' }} /></div>
            </div>
            <div className="nm">{t(`ui.t.${th}`)}{prefs.theme === th && <Check size={16} aria-hidden style={{ color: 'var(--primary)' }} />}</div>
          </button>); })}
      </div>
    </section>

    <section className="card" aria-labelledby="h-accent">
      <div className="card-h"><h2 id="h-accent">{t('ui.a.accent')}</h2></div>
      <Row title={t('ui.a.useAccent')} hint={t('ui.a.accentHint')}><Switch checked={!!prefs.accentColour} onChange={(v) => update({ accentColour: v ? '#7842D6' : null })} label={t('ui.a.useAccent')} /></Row>
      {prefs.accentColour && (
        <div className="row" style={{ paddingTop: '.75rem' }}>
          {PRESET_ACCENTS.map((c) => <button key={c} type="button" onClick={() => update({ accentColour: c })} aria-label={c} aria-pressed={prefs.accentColour?.toLowerCase() === c.toLowerCase()}
            style={{ width: 32, height: 32, borderRadius: '50%', background: c, border: prefs.accentColour?.toLowerCase() === c.toLowerCase() ? '3px solid var(--fg)' : '2px solid var(--border)', cursor: 'pointer' }} />)}
          <input type="color" value={prefs.accentColour} onChange={(e) => update({ accentColour: e.target.value })} aria-label={t('ui.a.accent')} style={{ width: 44, minHeight: 32, height: 32, padding: 2 }} />
        </div>)}
    </section>

    <section className="card" aria-labelledby="h-layout">
      <div className="card-h"><h2 id="h-layout">{t('ui.a.layout')}</h2></div>
      <Row title={t('ui.a.sidebarCollapsed')}><Switch checked={prefs.sidebarCollapsed} onChange={(v) => update({ sidebarCollapsed: v })} label={t('ui.a.sidebarCollapsed')} /></Row>
      <Row title={t('ui.a.sidebarStyle')}><Seg label={t('ui.a.sidebarStyle')} value={prefs.sidebarStyle} onChange={(v) => update({ sidebarStyle: v })} options={[['brand', t('ui.a.brand')], ['light', t('ui.a.lightSb')]]} /></Row>
      <Row title={t('ui.a.density')}><Seg label={t('ui.a.density')} value={prefs.density} onChange={(v) => update({ density: v })} options={[['comfortable', t('ui.a.comfortable')], ['compact', t('ui.a.compact')]]} /></Row>
      <Row title={t('ui.a.table')}><Seg label={t('ui.a.table')} value={prefs.tableDensity} onChange={(v) => update({ tableDensity: v })} options={[['comfortable', t('ui.a.comfortable')], ['compact', t('ui.a.compact')]]} /></Row>
      <Row title={t('ui.a.fontSize')}><Seg label={t('ui.a.fontSize')} value={String(prefs.fontScale) as '90'} onChange={(v) => update({ fontScale: Number(v) })} options={[['90', 'A−'], ['100', 'A'], ['112', 'A+'], ['125', 'A++']] as ['90', string][]} /></Row>
      <Row title={t('ui.a.radius')}><Seg label={t('ui.a.radius')} value={prefs.radius} onChange={(v) => update({ radius: v })} options={[['small', t('ui.a.small')], ['medium', t('ui.a.medium')], ['large', t('ui.a.large')]]} /></Row>
      <Row title={t('ui.a.motion')} hint={t('ui.a.motionHint')}><Switch checked={prefs.reducedMotion} onChange={(v) => update({ reducedMotion: v })} label={t('ui.a.motion')} /></Row>
    </section>

    {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} role="status">{msg.text}</div>}
    <div className="row">
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => reset()}><RotateCcw size={15} aria-hidden />{t('ui.a.reset')}</button>
      {can(me, 'settings.manage') && <button type="button" className="btn btn-ghost btn-sm" onClick={setDefault} title={t('ui.a.defaultsHint')}>{t('ui.a.setDefault')}</button>}
    </div>
  </>);
}
export default function Page() { const t = useT(); return <SettingsShell title={t('ui.a.title')} subtitle={t('ui.a.desc')}><Appearance /></SettingsShell>; }
