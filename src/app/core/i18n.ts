/**
 * Idiomas: español (en «/») e inglés (en «/en/»), con ngx-translate.
 *
 * Los textos están en public/i18n/es.json y en.json, agrupados por pantalla, con una clave
 * cada uno («SEND.CHOOSE_AND_SEND»). En las plantillas se usa el pipe `translate` de ngx-translate;
 * en el código, `t()`, que lee del mismo diccionario y se puede llamar fuera de Angular (al dibujar
 * en el lienzo, en los avisos…). `t()` depende de la señal `lang`, así que un `computed` o una
 * plantilla que la use se actualiza al cambiar de idioma sin recargar.
 *
 * Los huecos van con el formato de ngx-translate: «Vídeo {{p1}}» → t('X', { p1: 3 }).
 */
import { signal } from '@angular/core';

export type Lang = 'es' | 'en';
export const LANGS: Lang[] = ['es', 'en'];

const initial: Lang =
  typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'es';

/** Idioma actual (cambia sin recargar con setLang). */
export const lang = signal<Lang>(initial);
/** Idioma con el que se abrió la página (para lo que no necesita cambiar en vivo). */
export const LANG: Lang = initial;

export type Dict = Record<string, Record<string, string>>;
const dicts: Partial<Record<Lang, Dict>> = {};

/** Carga el diccionario de un idioma (cada uno va en su propio trozo de código). */
export async function loadLang(l: Lang): Promise<Dict> {
  if (!dicts[l]) dicts[l] = (l === 'en' ? await import('../../../public/i18n/en.json') : await import('../../../public/i18n/es.json')).default as Dict;
  return dicts[l]!;
}

/** Diccionario ya cargado de un idioma. */
export const dictOf = (l: Lang) => dicts[l];

function lookup(d: Dict | undefined, key: string): string | undefined {
  const i = key.indexOf('.');
  return i < 0 ? undefined : d?.[key.slice(0, i)]?.[key.slice(i + 1)];
}

/**
 * Texto de una clave en el idioma actual. Si no hay clave (o no es una clave), devuelve lo que
 * recibe: así sirve también para textos que son iguales en todos los idiomas («LOVE», «Polaroid»).
 */
export function tr(key: string, params?: Record<string, unknown>): string {
  const s = lookup(dicts[lang()], key) ?? lookup(dicts.es, key) ?? key;
  return params ? s.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in params ? String(params[k] ?? '') : m)) : s;
}

/**
 * Texto de los dibujos (postal, portada de revista…): vienen escritos en español dentro del SVG y
 * se buscan en la sección DRAWINGS del diccionario español para sacar su clave.
 */
export function trDrawing(es: string): string {
  const d = dicts.es?.['DRAWINGS'];
  if (!d || lang() === 'es') return es;
  const key = Object.keys(d).find((k) => d[k] === es.trim());
  return key ? es.replace(es.trim(), tr('DRAWINGS.' + key)) : es;
}

/**
 * El texto de muestra que pone la app al añadir un texto («Tu texto»), mientras nadie lo cambie,
 * sale en el idioma de la página; cualquier otro texto, tal cual.
 */
export function shownText(s: string): string {
  return LANGS.some((l) => lookup(dicts[l], 'STORE.YOUR_TEXT') === s) ? tr('STORE.YOUR_TEXT') : s;
}

/** Quienes quieren saber que ha cambiado el idioma (ngx-translate, los arreglos de accesibilidad…). */
const listeners: ((l: Lang, d: Dict) => void)[] = [];
export function onLangChange(fn: (l: Lang, d: Dict) => void): () => void {
  listeners.push(fn);
  return () => {
    const i = listeners.indexOf(fn);
    if (i >= 0) listeners.splice(i, 1);
  };
}

/**
 * Cambia de idioma sin recargar. Con `address` en false solo cambia los textos: la dirección y la
 * cabecera las pone quien cambia de página (pages.ts).
 */
export async function setLang(l: Lang, address = true) {
  try {
    localStorage.setItem('tesela.lang', l);
  } catch {
    /* sin almacenamiento */
  }
  if (l === lang()) return;
  const d = await loadLang(l);
  lang.set(l);
  for (const fn of listeners) fn(l, d);
  document.documentElement.lang = l;
  if (address) setAddress(l);
  document.querySelectorAll<HTMLAnchorElement>('a[data-es][data-en]').forEach((a) => a.setAttribute('href', a.dataset[l]!));
}

function setAddress(l: Lang) {
  // La base pasa a ser absoluta (la raíz de la web) para que los recursos se sigan cargando bien.
  const base = document.querySelector('base');
  const root = new URL(base?.getAttribute('href') ?? './', document.baseURI).href;
  base?.setAttribute('href', root);
  const url = new URL(l === 'en' ? 'en/' : './', root);
  history.replaceState(history.state, '', url.pathname + location.search + location.hash);
  const target = document.querySelector<HTMLLinkElement>('link[hreflang="' + l + '"]')?.href;
  if (target) {
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', target);
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', target);
  }
}

/** Error con texto traducible: su aviso cambia de idioma con el resto de la página. */
export class TrError extends Error {
  constructor(
    readonly key: string,
    readonly params?: Record<string, unknown>,
  ) {
    super(tr(key, params));
  }
}

/** Texto de un error para un aviso: vivo si es un TrError. */
export function errText(e: unknown): string | (() => string) {
  return e instanceof TrError ? () => tr(e.key, e.params) : (e as Error)?.message ?? String(e);
}
