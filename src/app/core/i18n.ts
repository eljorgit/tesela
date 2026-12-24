/**
 * Idiomas: español (en «/») e inglés (en «/en/»).
 *
 * La interfaz está escrita en español. En inglés se traduce el texto que llega a la página
 * (nodos de texto y atributos como aria-label o title) con el diccionario de `i18n-en.ts`,
 * más las frases de la portada estática que inyecta el HTML (window.__teselaDict).
 * Se puede cambiar de idioma sin recargar: se guarda el texto original de cada nodo y,
 * para el texto que ya venía en inglés en el HTML, se usa el diccionario al revés.
 *
 * Las claves pueden llevar `{}` como hueco: «Vídeo {}» traduce «Vídeo 3» → «Video 3».
 */
import { signal } from '@angular/core';
import { EN } from './i18n-en';

export type Lang = 'es' | 'en';

const initial: Lang =
  typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'es';

/** Idioma actual (cambia sin recargar con setLang). */
export const lang = signal<Lang>(initial);
/** Idioma con el que se abrió la página (para lo que no necesita cambiar en vivo). */
export const LANG: Lang = initial;

const exact = new Map<string, string>();
const reverse = new Map<string, string>();
const patterns: { re: RegExp; out: string }[] = [];

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function addPairs(pairs: [string, string][], own = false) {
  for (const [k, v] of pairs) {
    if (k.includes('{}')) {
      const re = new RegExp('^' + k.split('{}').map(escapeRe).join('([\\s\\S]+?)') + '$');
      patterns.push({ re, out: v });
    } else {
      exact.set(k, v);
      // Al volver al español, las frases de la portada mandan sobre las de la app («Exporta», no «Exportar»).
      if (own || !reverse.has(v)) reverse.set(v, k);
    }
  }
  // Primero los patrones con más texto fijo (más concretos).
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}

addPairs(Object.entries(EN));
// Frases de la portada estática (las pone el HTML generado al compilar).
const extra = typeof window !== 'undefined' ? (window as unknown as { __teselaDict?: [string, string][] }).__teselaDict : undefined;
if (extra) addPairs(extra, true);

function splitWs(s: string) {
  return s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
}

/** Español → inglés (si el idioma actual es inglés). */
export function tr(s: string): string {
  if (lang() === 'es' || !s) return s;
  return toEn(s);
}

function toEn(s: string): string {
  const m = splitWs(s);
  const core = m[2];
  if (!core) return s;
  let r = exact.get(core);
  if (r === undefined) {
    for (const p of patterns) {
      const mm = core.match(p.re);
      if (mm) {
        let i = 1;
        r = p.out.replace(/\{\}/g, () => toEn(mm[i++] ?? ''));
        break;
      }
    }
  }
  return r === undefined ? s : m[1] + r + m[3];
}

/** Inglés → español, solo frases exactas (para el texto que ya venía en inglés en el HTML). */
function toEs(s: string): string {
  const m = splitWs(s);
  const r = reverse.get(m[2]);
  return r === undefined ? s : m[1] + r + m[3];
}

const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];
/** Texto original (en español) de cada nodo traducido y lo último que escribimos en él. */
const origText = new WeakMap<Node, string>();
const wroteText = new WeakMap<Node, string>();
const origAttr = new WeakMap<Element, Map<string, string>>();
const wroteAttr = new WeakMap<Element, Map<string, string>>();

function skip(el: Element | null) {
  return !!el && (el.nodeName === 'SCRIPT' || el.nodeName === 'STYLE' || !!el.closest('[data-no-tr]'));
}

function translateText(n: Node) {
  if (skip(n.parentElement)) return;
  const cur = n.nodeValue ?? '';
  // Si el texto ya no es el que pusimos, lo ha cambiado la app: es un original nuevo.
  if (wroteText.get(n) !== cur) origText.set(n, cur);
  // El original es el texto tal y como lo escribió la app (español) o el HTML (inglés en /en/).
  const orig = origText.get(n) ?? cur;
  const next = lang() === 'en' ? toEn(orig) : toEs(orig);
  if (next !== cur) {
    n.nodeValue = next;
  }
  wroteText.set(n, next);
}

function translateAttrs(el: Element) {
  let o = origAttr.get(el);
  let w = wroteAttr.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    if (!o) origAttr.set(el, (o = new Map()));
    if (!w) wroteAttr.set(el, (w = new Map()));
    if (w.get(a) !== v) o.set(a, v);
    const orig = o.get(a) ?? v;
    const next = lang() === 'en' ? toEn(orig) : toEs(orig);
    if (next !== v) el.setAttribute(a, next);
    w.set(a, next);
  }
}

function translateNode(n: Node) {
  if (n.nodeType === Node.TEXT_NODE) translateText(n);
  else if (n.nodeType === Node.ELEMENT_NODE) {
    const el = n as Element;
    if (skip(el)) return;
    translateAttrs(el);
    for (let c = el.firstChild; c; c = c.nextSibling) translateNode(c);
  }
}

let observing = false;

/** Traduce la página y todo lo que se pinte después (en los dos idiomas, para poder cambiar). */
export function startTranslation(root: Element = document.body) {
  if (lang() === 'en') translateNode(root);
  if (observing) return;
  observing = true;
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(translateNode);
      else translateNode(m.target);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Cambia de idioma sin recargar: traduce la página y pone la dirección del otro idioma. */
export function setLang(l: Lang) {
  try {
    localStorage.setItem('tesela.lang', l);
  } catch {
    /* sin almacenamiento */
  }
  if (l === lang()) return;
  lang.set(l);
  document.documentElement.lang = l;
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
  document.querySelectorAll<HTMLAnchorElement>('a[data-es][data-en]').forEach(a => a.href = a.dataset[l]!);
  translateNode(document.body);
  // Enlaces a páginas que existen en los dos idiomas (privacidad): al del idioma elegido.
  document.querySelectorAll<HTMLAnchorElement>('a[href]').forEach((a) => {
    const h = a.getAttribute('href')!;
    if (/(^|\/)privacidad\/$/.test(h) && l === 'en') a.setAttribute('href', new URL('en/privacy/', root).pathname);
    else if (/(^|\/)en\/privacy\/$/.test(h) && l === 'es') a.setAttribute('href', new URL('privacidad/', root).pathname);
  });
  document.title = l === 'en' ? toEn(document.title) : toEs(document.title);
}
