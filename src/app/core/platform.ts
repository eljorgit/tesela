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

const TYPES: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/** Un archivo con tipo y nombre que el menú de compartir acepta (sin tipo o con nombres raros falla sin avisar). */
function shareable(f: File): File {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  const type = f.type || TYPES[ext] || 'application/octet-stream';
  const name = f.name.replace(/[^\p{L}\p{N} ._-]/gu, '_');
  return type === f.type && name === f.name ? f : new File([f], name, { type, lastModified: f.lastModified });
}

/**
 * Abre el menú de compartir con estos archivos. Devuelve null si ha ido bien (o se canceló) y, si no,
 * un texto para enseñar (antes los fallos se tragaban y parecía que el botón no hacía nada).
 */
export async function shareFiles(files: File[]): Promise<string | null> {
  const list = files.map(shareable);
  try {
    if (navigator.canShare && !navigator.canShare({ files: list })) {
      return list.length > 1
        ? 'Este navegador no deja compartir todos a la vez. Compártelos de uno en uno o descárgalos.'
        : 'Este navegador no deja compartir este archivo. Descárgalo.';
    }
    await navigator.share({ files: list });
    return null;
  } catch (e) {
    const err = e as Error;
    if (err.name === 'AbortError') return null;
    if (err.name === 'NotAllowedError')
      return list.length > 1
        ? 'El sistema no ha dejado compartirlos todos juntos (puede que pesen demasiado). Prueba de uno en uno o descárgalos.'
        : 'El sistema no ha dejado compartir este archivo (puede que pese demasiado). Descárgalo.';
    return 'No se ha podido compartir. Prueba a descargarlo.';
  }
}
