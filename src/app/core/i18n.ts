/**
 * Idiomas: español (por defecto, en «/») e inglés (en «/en/»).
 *
 * El HTML de cada idioma lleva su `<html lang>`, que es lo que se lee aquí. La interfaz está
 * escrita en español; en inglés se traduce el texto que llega a la página (nodos de texto y
 * atributos como aria-label o title) con el diccionario de `i18n-en.ts`. Así ningún texto se
 * queda sin traducir aunque venga de un mensaje o de un componente de PrimeNG.
 *
 * Las claves pueden llevar `{}` como hueco: «Vídeo {}» traduce «Vídeo 3» → «Video 3».
 * Lo que cae en un hueco también se traduce, por si es otra frase conocida.
 */
import { EN } from './i18n-en';

export type Lang = 'es' | 'en';

export const LANG: Lang =
  typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('en') ? 'en' : 'es';

const exact = new Map<string, string>();
const patterns: { re: RegExp; out: string }[] = [];

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

if (LANG === 'en') {
  for (const [k, v] of Object.entries(EN)) {
    if (k.includes('{}')) {
      const re = new RegExp('^' + k.split('{}').map(escapeRe).join('([\\s\\S]+?)') + '$');
      patterns.push({ re, out: v });
    } else {
      exact.set(k, v);
    }
  }
  // Primero los patrones con más texto fijo (más concretos).
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
}

/** Traduce un texto al idioma de la página (en español lo deja igual). */
export function tr(s: string): string {
  if (LANG === 'es' || !s) return s;
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  const core = m[2];
  if (!core) return s;
  let r = exact.get(core);
  if (r === undefined) {
    for (const p of patterns) {
      const mm = core.match(p.re);
      if (mm) {
        let i = 1;
        r = p.out.replace(/\{\}/g, () => tr(mm[i++] ?? ''));
        break;
      }
    }
  }
  return r === undefined ? s : m[1] + r + m[3];
}

const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];

function translateNode(n: Node) {
  if (n.nodeType === Node.TEXT_NODE) {
    const p = n.parentElement;
    if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.closest('[data-no-tr]'))) return;
    const t = tr(n.nodeValue ?? '');
    if (t !== n.nodeValue) n.nodeValue = t;
  } else if (n.nodeType === Node.ELEMENT_NODE) {
    const el = n as Element;
    if (el.hasAttribute('data-no-tr')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v) {
        const t = tr(v);
        if (t !== v) el.setAttribute(a, t);
      }
    }
    for (let c = el.firstChild; c; c = c.nextSibling) translateNode(c);
  }
}

/** En inglés, traduce la página y todo lo que se pinte después. */
export function startTranslation(root: Element = document.body) {
  if (LANG === 'es') return;
  translateNode(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') translateNode(m.target);
      else if (m.type === 'attributes') translateNode(m.target);
      else m.addedNodes.forEach(translateNode);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
