/** Detalles de la plataforma para adaptar iconos y acciones. */
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';

/** iPhone, iPad (también el iPadOS que se presenta como Mac) y Mac. */
export const IS_APPLE = /iPad|iPhone|iPod|Macintosh|Mac OS X/.test(ua);

/** Icono de compartir como en cada sistema: caja con flecha en Apple, tres puntos unidos en el resto. */
export const SHARE_ICON = IS_APPLE ? 'bi bi-box-arrow-up' : 'bi bi-share';

/** ¿Este navegador puede compartir archivos (menú del sistema: Instagram, WhatsApp, Guardar…)? */
export function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'tesela.mp4', { type: 'video/mp4' })] });
  } catch {
    return false;
  }
}
