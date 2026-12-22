import { lang } from './i18n';
export function fmtTime(s: number): string {
  if (!isFinite(s) || s < 0) s = 0;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function fmtBytes(b: number): string {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  // Con coma decimal en español («29,0 MB»).
  const mb = (b / 1024 / 1024).toFixed(1);
  return `${lang() === 'en' ? mb : mb.replace('.', ',')} MB`;
}
