// Shared by the server layout (first paint) and the client provider (live changes).
export const THEMES = ['light', 'dark', 'system', 'royal', 'midnight', 'emerald', 'graphite'] as const;
export type Theme = (typeof THEMES)[number];
export type Prefs = {
  theme: Theme; accentColour: string | null; sidebarCollapsed: boolean; sidebarStyle: 'brand' | 'light';
  density: 'comfortable' | 'compact'; fontScale: number; reducedMotion: boolean; radius: 'small' | 'medium' | 'large'; tableDensity: 'comfortable' | 'compact';
};
export const DEFAULT_PREFS: Prefs = { theme: 'light', accentColour: null, sidebarCollapsed: false, sidebarStyle: 'brand', density: 'comfortable', fontScale: 100, reducedMotion: false, radius: 'medium', tableDensity: 'comfortable' };
export const PREF_COOKIE = 'skh_ui';

const HEX = /^#[0-9a-fA-F]{6}$/;
/** Parse and validate the cookie; anything unexpected falls back to defaults (cookie is user-controlled). */
export function decodePrefs(raw: string | undefined): Prefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const o = JSON.parse(decodeURIComponent(raw)) as Partial<Prefs>;
    const p = { ...DEFAULT_PREFS };
    if (THEMES.includes(o.theme as Theme)) p.theme = o.theme as Theme;
    if (typeof o.accentColour === 'string' && HEX.test(o.accentColour)) p.accentColour = o.accentColour;
    if (typeof o.sidebarCollapsed === 'boolean') p.sidebarCollapsed = o.sidebarCollapsed;
    if (o.sidebarStyle === 'light' || o.sidebarStyle === 'brand') p.sidebarStyle = o.sidebarStyle;
    if (o.density === 'compact' || o.density === 'comfortable') p.density = o.density;
    if (typeof o.fontScale === 'number' && o.fontScale >= 90 && o.fontScale <= 125) p.fontScale = Math.round(o.fontScale);
    if (typeof o.reducedMotion === 'boolean') p.reducedMotion = o.reducedMotion;
    if (o.radius === 'small' || o.radius === 'medium' || o.radius === 'large') p.radius = o.radius;
    if (o.tableDensity === 'compact' || o.tableDensity === 'comfortable') p.tableDensity = o.tableDensity;
    return p;
  } catch { return DEFAULT_PREFS; }
}
export const encodePrefs = (p: Prefs) => encodeURIComponent(JSON.stringify(p));

/** Attributes for <html>. Values are validated, so they are safe to render server-side. */
export function htmlAttrs(p: Prefs): Record<string, string | undefined> {
  const style = [`--font-scale:${p.fontScale / 100}`, p.accentColour && HEX.test(p.accentColour) ? `--accent-user:${p.accentColour}` : ''].filter(Boolean).join(';');
  return {
    'data-theme': p.theme, 'data-sidebar': p.sidebarStyle, 'data-density': p.density, 'data-radius': p.radius, 'data-table': p.tableDensity,
    'data-motion': p.reducedMotion ? 'reduce' : undefined, 'data-accent': p.accentColour ? 'on' : undefined, style,
  };
}
