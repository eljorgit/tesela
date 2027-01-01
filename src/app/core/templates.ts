/**
 * Plantillas propias: el diseño de una historia (huecos, barras, forma, fondo, separación…)
 * sin las fotos. Se guardan en el navegador y se comparten con un enlace o un QR que lleva
 * la plantilla entera dentro, sin servidor.
 */
import { lang, tr } from './i18n';
import { LayoutNode } from './layout';
import { Format, StyleSettings, normalizeFormat } from './models';
import { CreativeLayout } from './shapes';

export const TEMPLATE_PARAM = 'plantilla';
const KEY = 'tesela.templates';

export interface Template {
  id: string;
  name: string;
  /** Número de fotos/vídeos para el que está hecha. */
  count: number;
  layout: LayoutNode;
  creative: CreativeLayout | null;
  style: StyleSettings;
  /** Formato para el que está hecha (sin él: historia). */
  format?: Format;
  createdAt: number;
}

export function loadTemplates(): Template[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Template[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveTemplates(list: Template[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* sin almacenamiento */
  }
}

// --- Enlace: la plantilla va codificada en la propia URL (base64url) ---

function toB64url(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Redondea los números para que el enlace (y el QR) sean más cortos. */
function compact(v: unknown): unknown {
  if (typeof v === 'number') return Math.round(v * 10000) / 10000;
  if (Array.isArray(v)) return v.map(compact);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, compact(x)]));
  return v;
}

export function templateLink(t: Template): string {
  const { id: _id, createdAt: _c, ...rest } = t;
  const payload = toB64url(JSON.stringify(compact({ v: 1, ...rest })));
  return `${location.origin}${location.pathname}?${lang() === 'en' ? 'template' : TEMPLATE_PARAM}=${payload}`;
}

/** Lee una plantilla de la URL (si la hay). */
/** La plantilla del enlace; 'bad' si el enlace trae una plantilla que no se puede leer. */
export function templateFromUrl(): Omit<Template, 'id' | 'createdAt'> | 'bad' | null {
  const q = new URLSearchParams(location.search);
  const p = q.get(TEMPLATE_PARAM) ?? q.get('template');
  if (!p) return null;
  try {
    const t = JSON.parse(fromB64url(p));
    if (!t || typeof t.count !== 'number' || !t.layout || !t.style) return 'bad';
    return {
      name: String(t.name || tr('COMMON.TEMPLATE')),
      count: t.count,
      layout: t.layout,
      creative: t.creative ?? null,
      style: t.style,
      format: normalizeFormat(t.format),
    };
  } catch {
    return 'bad';
  }
}

export function clearTemplateFromUrl() {
  const u = new URL(location.href);
  u.searchParams.delete(TEMPLATE_PARAM);
  u.searchParams.delete('template');
  history.replaceState(null, '', u.pathname + u.search + u.hash);
}

/** Mismo formato (historia, o post con la misma proporción y número de diapositivas). */
export function sameFormat(a: Format | undefined, b: Format | undefined): boolean {
  const x = normalizeFormat(a);
  const y = normalizeFormat(b);
  if (x.kind !== y.kind) return false;
  return x.kind === 'story' || (x.ratio === y.ratio && x.slides === y.slides);
}

/** Texto corto del formato: «Historia», «Post 4:5», «Carrusel 4:5 · 3». */
export function formatLabel(f: Format | undefined): string {
  const x = normalizeFormat(f);
  if (x.kind === 'story') return tr('COMMON.STORY');
  return x.slides > 1 ? tr('TEMPLATES.CAROUSEL', { p1: x.ratio, p2: x.slides }) : `Post ${x.ratio}`;
}
