import { onLangChange, tr } from './i18n';

/**
 * Elegir fotos y vídeos. En Android el navegador abre directamente la galería; aquí se pregunta
 * antes si se quiere la galería o los archivos del móvil (en los archivos solo se aceptan
 * imágenes y vídeos). En iPhone y en el ordenador se abre el selector de siempre.
 */
const IS_ANDROID = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

const GALLERY = 'image/*,video/*';
const EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'bmp', 'mp4', 'mov', 'm4v', 'webm', '3gp', 'mkv'];
// Tipos concretos (no comodines) para que Android abra el gestor de archivos y no la galería.
const FILES = [
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif', 'image/bmp',
  'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-matroska',
  ...EXT.map((e) => '.' + e),
  // Un tipo que no es foto ni vídeo: si no, Chrome en Android abre igualmente el selector de fotos.
  // Lo que no sea foto o vídeo se quita después (filterInputs).
  'application/octet-stream',
].join(',');

export function isMedia(f: File) {
  if (/^(image|video)\//.test(f.type)) return true;
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  return EXT.includes(ext);
}

/** Dónde se pulsó por última vez (para abrir el menú junto al botón en el ordenador). */
let lastPress: { x: number; y: number; at?: number } | null = null;
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', (e) => (lastPress = { x: e.clientX, y: e.clientY, at: Date.now() }), true);
}
const isDesktop = () => typeof matchMedia !== 'undefined' && matchMedia('(min-width: 700px) and (pointer: fine)').matches;

let filtering = false;
/** Quita de cualquier selector de archivos lo que no sea foto o vídeo (PDF, documentos…). */
function filterInputs() {
  if (filtering || typeof document === 'undefined') return;
  filtering = true;
  document.addEventListener(
    'change',
    (e) => {
      const input = e.target as HTMLInputElement;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.files?.length) return;
      if (!/image|video/.test(input.accept)) return;
      const all = [...input.files];
      const ok = all.filter(isMedia);
      if (ok.length === all.length) return;
      const dt = new DataTransfer();
      ok.forEach((f) => dt.items.add(f));
      input.files = dt.files;
      toast(ok.length ? 'PICK.ONLY_PHOTOS_AND_VIDEOS_CAN_BE' : 'PICK.ONLY_PHOTOS_AND_VIDEOS_CAN_BE_2');
      if (!ok.length) e.stopImmediatePropagation();
    },
    true,
  );
}
filterInputs();

/** Aviso breve (fuera de Angular). Recibe la clave: si cambia el idioma mientras se ve, cambia con él. */
function toast(key: string) {
  const t = document.createElement('div');
  t.className = 'pick-toast';
  t.textContent = tr(key);
  document.body.appendChild(t);
  const off = onLangChange(() => (t.textContent = tr(key)));
  setTimeout(() => {
    t.remove();
    off();
  }, 3500);
}

/**
 * Abre el selector. En Android antes se elige entre galería y archivos; si se pasa `remote`,
 * además aparece «Desde otro dispositivo» (en cualquier dispositivo).
 */
export function openPicker(input: HTMLInputElement, remote?: () => void) {
  // Un selector que solo admite fotos se queda así (sin vídeos).
  const onlyImages = (input.dataset['accept'] ??= input.accept) === 'image/*';
  const gallery = onlyImages ? 'image/*' : GALLERY;
  if (!IS_ANDROID && !remote) {
    input.accept = gallery;
    input.click();
    return;
  }
  document.querySelector('.pick-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.className = 'pick-sheet';
  sheet.innerHTML = `
    <div class="pick-back"></div>
    <div class="pick-box" role="dialog" aria-label="${tr('PICK.FROM_WHERE')}">
      <div class="pick-title">${tr('PICK.FROM_WHERE')}</div>
      ${
        IS_ANDROID
          ? `<button type="button" data-k="g"><i class="bi bi-images"></i><span><b>${tr('PICK.GALLERY')}</b><small>${tr('PICK.YOUR_PHOTOS_AND_VIDEOS')}</small></span></button>
      <button type="button" data-k="f"><i class="bi bi-folder2-open"></i><span><b>${tr('PICK.FILES')}</b><small>${tr('PICK.DOWNLOADS_DRIVE_AND_OTHER_FOLDERS')}</small></span></button>`
          : `<button type="button" data-k="g"><i class="bi bi-folder2-open"></i><span><b>${tr('PICK.FROM_THIS_DEVICE')}</b><small>${tr('PICK.YOUR_PHOTOS_AND_VIDEOS')}</small></span></button>`
      }
      ${remote ? `<button type="button" data-k="r"><i class="bi bi-qr-code"></i><span><b>${tr('COMMON.FROM_ANOTHER_DEVICE')}</b><small>${tr('PICK.SCAN_A_QR_CODE_WITH_YOUR')}</small></span></button>` : ''}
    </div>`;
  const back = document.activeElement as HTMLElement | null;
  const close = () => {
    sheet.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  // Escape cierra; Tab se queda dentro del menú.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      back?.focus?.();
    } else if (e.key === 'Tab') {
      const bs = [...sheet.querySelectorAll('button')] as HTMLElement[];
      const i = bs.indexOf(document.activeElement as HTMLElement);
      const j = e.shiftKey ? (i <= 0 ? bs.length - 1 : i - 1) : i >= bs.length - 1 ? 0 : i + 1;
      e.preventDefault();
      bs[j]?.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  const focusFirst = () => requestAnimationFrame(() => (sheet.querySelector('button') as HTMLElement | null)?.focus());
  sheet.querySelector('.pick-box')!.setAttribute('aria-modal', 'true');
  sheet.querySelector('.pick-back')!.addEventListener('click', close);
  sheet.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => {
      close();
      if (b.dataset['k'] === 'r') return remote?.();
      input.accept = b.dataset['k'] === 'f' ? (onlyImages ? FILES.split(',').filter((t) => !/video|mp4|mov|m4v|webm|3gp|mkv/.test(t)).join(',') : FILES) : gallery;
      input.click();
    }),
  );
  // En el ordenador, un menú pequeño junto a donde se ha pulsado (como un menú contextual).
  // Con el teclado (o un clic viejo) se abre junto al botón que tiene el foco.
  const fresh = lastPress && Date.now() - (lastPress.at ?? 0) < 1500 ? lastPress : null;
  const fr = !fresh && back && back !== document.body ? back.getBoundingClientRect() : null;
  const anchor = fresh ?? (fr ? { x: fr.left + 12, y: fr.bottom - 4 } : null);
  if (isDesktop() && anchor) {
    sheet.classList.add('pop');
    const box = sheet.querySelector('.pick-box') as HTMLElement;
    document.body.appendChild(sheet);
    // Se coloca y se vuelve a medir: el ancho final puede cambiar al cargar iconos o fuentes.
    const place = () => {
      // offsetWidth no cuenta la animación de escala (getBoundingClientRect sí).
      const r = { width: box.offsetWidth, height: box.offsetHeight };
      const x = Math.min(Math.max(8, anchor.x - 12), innerWidth - r.width - 8);
      const below = anchor.y + 10;
      const y = below + r.height > innerHeight - 8 ? Math.max(8, anchor.y - r.height - 10) : below;
      box.style.left = `${Math.max(8, x)}px`;
      box.style.top = `${y}px`;
    };
    place();
    requestAnimationFrame(place);
    focusFirst();
    return;
  }
  document.body.appendChild(sheet);
  focusFirst();
}
