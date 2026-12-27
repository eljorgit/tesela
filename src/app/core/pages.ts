/**
 * Navegación sin recargar entre la portada, las guías y la privacidad.
 *
 * Cada dirección es un HTML completo hecho al compilar (scripts/landing.mjs), así que se abre y se
 * indexa sin JavaScript. Con la app en marcha, un enlace con `data-spa` pide ese mismo HTML y cambia
 * solo el contenido, los datos de la cabecera (título, canonical…) y la dirección: la barra de arriba,
 * el pie y el proyecto abierto se quedan. Si algo falla, el enlace se abre como uno normal.
 */
import { signal } from '@angular/core';
import { Lang, lang, setLang } from './i18n';

/** ¿Se está viendo una página de texto (guía o privacidad) y no la portada o el editor? */
export const onPage = signal(typeof document !== 'undefined' && document.body.classList.contains('page'));

/** Raíz de la web, según la <base> de la página (vale también en una subcarpeta). */
const ROOT = new URL(document.baseURI).href;
export const homeHref = () => new URL(lang() === 'en' ? 'en/' : './', ROOT).pathname;

/** Lo que cambia en <head> de una página a otra. */
const HEAD =
  'title, meta[name="description"], link[rel="canonical"], link[rel="alternate"][hreflang], meta[property^="og:"], meta[property^="article:"], meta[name^="twitter:"], script[type="application/ld+json"]';

const cache = new Map<string, Promise<Document>>();
const positions = new Map<string, number>();
let shown = location.pathname;
let turn = 0;

/** Dirección de esta misma página en otro idioma. */
export function altHref(l: Lang): string {
  const href = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${l}"]`)?.getAttribute('href');
  // El enlace lleva el dominio público: aquí interesa la ruta, también en local.
  return onPage() && href ? new URL(href).pathname : new URL(l === 'en' ? 'en/' : './', ROOT).pathname;
}

function load(path: string): Promise<Document> {
  let p = cache.get(path);
  if (!p) {
    // Con index.html, el service worker puede servirla sin conexión.
    p = fetch(path + 'index.html').then(async (r) => {
      if (!r.ok) throw new Error(`${r.status} ${path}`);
      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      if (!doc.querySelector('#page, #landing')) throw new Error(`Sin contenido: ${path}`);
      return doc;
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p;
}

/** Cambia de página. `y`: a qué altura queda (al volver atrás, donde estaba). */
async function show(url: URL, mode: 'push' | 'replace' | 'pop', y = 0) {
  const mine = ++turn;
  let doc: Document;
  try {
    doc = await load(url.pathname);
  } catch {
    if (mode === 'pop') location.reload();
    else location.assign(url);
    return;
  }
  if (mine !== turn) return; // se ha pulsado otro enlace mientras tanto
  const l: Lang = doc.documentElement.lang === 'en' ? 'en' : 'es';
  if (mode === 'push') history.pushState(null, '', url);
  if (mode === 'replace') history.replaceState(history.state, '', url);
  shown = url.pathname;

  const page = doc.querySelector('#page');
  document.getElementById('page')?.remove();
  // La portada, una vez puesta, se queda (oculta en las guías) salvo al cambiar de idioma: entonces
  // se pone la del otro idioma, que ya viene escrita en el HTML. Una guía se cambia entera.
  if (l !== lang()) {
    document.getElementById('landing')?.remove();
    const foot = doc.querySelector('.l-foot');
    if (foot) document.querySelector('.l-foot')?.replaceWith(document.importNode(foot, true));
  }
  const next = page ?? (document.getElementById('landing') ? null : doc.querySelector('#landing'));
  if (next) document.querySelector('.l-foot')!.before(document.importNode(next, true));
  pickShots();
  document.head.querySelectorAll(HEAD).forEach((e) => e.remove());
  if (l !== lang()) await setLang(l, false);
  doc.head.querySelectorAll(HEAD).forEach((e) => document.head.append(document.importNode(e, true)));
  // El título de la pestaña, también por su nombre: cambiar el elemento <title> no siempre lo refresca.
  if (doc.title) document.title = doc.title;

  document.body.classList.toggle('page', !!page);
  if (page) document.body.classList.remove('home');
  onPage.set(!!page);

  // Al volver a la portada, la app la pinta en el siguiente fotograma: la altura se pone después.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'instant' });
      if (page && mode === 'push') document.querySelector<HTMLElement>('#page h1')?.focus({ preventScroll: true });
    }),
  );
  if (mode === 'push') {
    try {
      (window as unknown as { goatcounter?: { count?: (o: { path: string; title: string }) => void } }).goatcounter?.count?.({ path: url.pathname, title: document.title });
    } catch {
      /* sin estadísticas */
    }
  }
}

/** Va a una dirección de la web sin recargar. */
export function go(href: string) {
  const url = new URL(href, ROOT);
  positions.set(shown, window.scrollY);
  return show(url, 'push');
}

/** Cambia de idioma sin recargar: la portada o la guía se cambian por su versión en el otro idioma. */
export function switchLang(l: Lang) {
  try {
    localStorage.setItem('tesela.lang', l);
  } catch {
    /* sin almacenamiento */
  }
  if (l === lang()) return;
  void show(new URL(altHref(l), ROOT), 'replace', window.scrollY);
}

/** Capturas de las guías en móvil u ordenador: lo último elegido o, si no, lo que use quien lee. */
const SHOTS = 'tesela.guide-ui';
function pickShots() {
  let ui: string | null = null;
  try {
    ui = localStorage.getItem(SHOTS);
  } catch {
    /* sin almacenamiento */
  }
  if (ui !== 'mobile' && ui !== 'desktop') ui = matchMedia('(hover: hover) and (pointer: fine)').matches ? 'desktop' : 'mobile';
  const input = document.querySelector<HTMLInputElement>(`input[name="guide-ui"][value="${ui}"]`);
  if (input) input.checked = true;
}

function linkOf(e: Event) {
  return (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[data-spa]') ?? null;
}

export function startPages() {
  // Con la base relativa («../»), los recursos dejarían de encontrarse al cambiar la dirección.
  document.querySelector('base')?.setAttribute('href', ROOT);
  document.addEventListener('click', (e) => {
    const a = linkOf(e);
    if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void go(a.href);
  });
  pickShots();
  document.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name !== 'guide-ui') return;
    try {
      localStorage.setItem(SHOTS, input.value);
    } catch {
      /* sin almacenamiento */
    }
  });
  // Se pide al acercarse al enlace: al pulsarlo ya suele estar.
  for (const type of ['pointerover', 'focusin'])
    document.addEventListener(type, (e) => {
      const a = linkOf(e);
      if (a) load(new URL(a.href).pathname).catch(() => undefined);
    }, { passive: true });
  window.addEventListener('popstate', () => {
    if (location.pathname === shown) return;
    positions.set(shown, window.scrollY);
    void show(new URL(location.href), 'pop', positions.get(location.pathname) ?? 0);
  });
}
