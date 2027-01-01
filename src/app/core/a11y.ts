import { onLangChange, tr } from './i18n';
/**
 * Arreglos de accesibilidad para piezas de PrimeNG que no se pueden configurar desde fuera:
 *  - el botón × de los diálogos sin nombre,
 *  - el desplegable de los selectores, que se anuncia como «dropdown trigger» en inglés.
 * Los nombres salen en el idioma de la página y se vuelven a poner al cambiar de idioma.
 */
const FIXES: [string, string][] = [
  ['.p-dialog-close-button:not([aria-label]), .p-dialog-close-button[aria-label=""], .p-dialog-close-button[aria-label="Close"]', 'COMMON.CLOSE'],
  ['[aria-label="dropdown trigger"]', 'A11Y.SHOW_OPTIONS'],
];
const RESET = ['Restablecer', 'Reset'];

function fix(root: ParentNode) {
  for (const [sel, key] of FIXES) root.querySelectorAll(sel).forEach((el) => el.setAttribute('data-a11y-name', key));
  root.querySelectorAll('[data-a11y-name]').forEach((el) => el.setAttribute('aria-label', tr(el.getAttribute('data-a11y-name')!)));
  // Botones «Restablecer» de cada fila: llevan el nombre del ajuste («Restablecer: Zoom»).
  root.querySelectorAll<HTMLElement>('button.reset').forEach((b) => {
    const row = b.closest('.slider-row, .row');
    const name = row?.querySelector(':scope > span, :scope > label')?.textContent?.trim();
    if (!name) return;
    const label = `${tr('COMMON.RESET')}: ${name}`;
    const cur = b.getAttribute('aria-label') ?? '';
    // Solo los que de verdad restablecen (no, p. ej., el de intercambiar colores).
    if (!RESET.some((r) => cur === r || cur.startsWith(r + ':'))) return;
    if (cur !== label) b.setAttribute('aria-label', label);
  });
  // Grupos de opciones sin nombre: toman el del título que tienen justo encima («Forma», «Fondo»…).
  root.querySelectorAll<HTMLElement>('[role="radiogroup"]:not([aria-label]):not([aria-labelledby])').forEach((g) => {
    const host = g.parentElement?.tagName === 'APP-CHIPS' ? g.parentElement : g;
    let prev = host.previousElementSibling as HTMLElement | null;
    while (prev && !prev.matches('.label, .sub-label, label') && !prev.textContent?.trim()) prev = prev.previousElementSibling as HTMLElement | null;
    const name = prev?.matches('.label, .sub-label, label') ? prev.textContent?.trim() : '';
    if (name) g.setAttribute('aria-label', name);
  });
  // Ventanitas (popover) sin nombre: toman el del grupo que llevan dentro (p. ej. «Elegir color»).
  root.querySelectorAll('.p-popover:not([aria-label])').forEach((el) => {
    const named = el.querySelector('[role="group"][aria-label]');
    if (named) el.setAttribute('aria-label', named.getAttribute('aria-label')!);
  });
}

export function startA11yFixes() {
  if (typeof document === 'undefined') return;
  fix(document);
  // Al cambiar de idioma, los nombres puestos aquí se rehacen cuando la app ya ha cambiado sus textos.
  onLangChange(() => requestAnimationFrame(() => requestAnimationFrame(() => fix(document))));
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fix(document);
    });
  }).observe(document.body, { subtree: true, childList: true });
}

/**
 * Diálogos: al abrirse, el foco entra en ellos (si se ha quedado fuera, va al botón de cerrar);
 * mientras están abiertos, Tab no sale; al cerrarse, el foco vuelve a donde estaba.
 */
const DIALOG = '.p-dialog[role="dialog"], .p-dialog, [role="dialog"][aria-modal="true"]';
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const opened = new Map<Element, HTMLElement | null>();

function visible(el: Element) {
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
function topDialog(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>(DIALOG)].filter(visible);
  return all[all.length - 1] ?? null;
}
function enter(d: HTMLElement) {
  if (opened.has(d)) return;
  opened.set(d, document.activeElement as HTMLElement | null);
  setTimeout(() => {
    if (d.contains(document.activeElement)) return;
    const target =
      d.querySelector<HTMLElement>('.p-dialog-close-button, button.close') ??
      [...d.querySelectorAll<HTMLElement>(FOCUSABLE)].find(visible) ??
      d;
    if (target === d && !d.hasAttribute('tabindex')) d.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }, 60);
}
function leave(d: Element) {
  const back = opened.get(d);
  opened.delete(d);
  setTimeout(() => {
    if (back && back.isConnected && !topDialog()) back.focus({ preventScroll: true });
  }, 30);
}

export function startDialogFocus() {
  if (typeof document === 'undefined') return;
  let queued = false;
  const check = () => {
    queued = false;
    for (const d of document.querySelectorAll<HTMLElement>(DIALOG)) if (visible(d)) enter(d);
    for (const d of [...opened.keys()]) if (!d.isConnected || !visible(d)) leave(d);
  };
  // Solo altas y bajas de nodos, y como mucho una vez por fotograma.
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }).observe(document.body, { subtree: true, childList: true });
  // Tab no sale del diálogo de arriba.
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Tab') return;
      const d = topDialog();
      if (!d) return;
      const items = [...d.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const a = document.activeElement as HTMLElement | null;
      if (!a || !d.contains(a)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && a === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && a === last) {
        e.preventDefault();
        first.focus();
      }
    },
    true,
  );
}

/** En las filas que se desplazan de lado (categorías de emojis, pegatinas…), lo que recibe el foco se ve entero. */
export function startFocusIntoView() {
  if (typeof document === 'undefined') return;
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement | null;
    const row = el?.closest?.('.emoji-tabs, .deco-tabs, .fonts, .story-strip, .strip') as HTMLElement | null;
    if (!el || !row || row.scrollWidth <= row.clientWidth) return;
    const r = el.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (r.left < b.left + 4) row.scrollLeft -= b.left + 24 - r.left;
    else if (r.right > b.right - 4) row.scrollLeft += r.right - b.right + 24;
  });
}
