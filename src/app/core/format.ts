import { lang } from './i18n';
/** Un decimal, con coma en español («2,3»). */
export function n1(v: number): string {
  const t = (v ?? 0).toFixed(1);
  return lang() === 'en' ? t : t.replace('.', ',');
}

/** Dos decimales, con coma en español («0,15»). */
export function n2(v: number): string {
  const t = (Math.round((v ?? 0) * 100) / 100).toFixed(2);
  return lang() === 'en' ? t : t.replace('.', ',');
}

export function fmtTime(s: number): string {
  if (!isFinite(s) || s < 0) s = 0;
  if (s < 60) return `${n1(s)} s`;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function fmtBytes(b: number): string {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)}\u00a0KB`;
  // Con coma decimal en español («29,0 MB»).
  const mb = (b / 1024 / 1024).toFixed(1);
  return `${lang() === 'en' ? mb : mb.replace('.', ',')}\u00a0MB`;
}

/** Un porcentaje como se escribe en cada idioma: «50 %» en español, "50%" en inglés. */
export function pct(n: number): string {
  // En español con espacio que no se parte: «100» y «%» siempre en la misma línea.
  return lang() === 'en' ? `${Math.round(n)}%` : `${Math.round(n)}\u00a0%`;
}
