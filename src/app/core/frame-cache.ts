import { Drawable, elementDrawable } from './render';

/**
 * Mientras un vídeo busca un punto (bucle, recorte, resincronización) el navegador
 * no tiene fotograma y saldría en negro: se pinta el último fotograma bueno.
 */
const cache = new Map<string, HTMLCanvasElement>();

export function previewDrawable(id: string, el: HTMLImageElement | HTMLVideoElement): Drawable | null {
  const live = elementDrawable(el);
  if (!(el instanceof HTMLVideoElement)) return live;
  let c = cache.get(id);
  if (live && !el.seeking) {
    const s = Math.min(1, 640 / Math.max(live.w, live.h));
    const w = Math.max(1, Math.round(live.w * s));
    const h = Math.max(1, Math.round(live.h * s));
    if (!c) {
      c = document.createElement('canvas');
      cache.set(id, c);
    }
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    c.getContext('2d')!.drawImage(el, 0, 0, w, h);
    return live;
  }
  if (c && c.width > 1) {
    const cc = c;
    return { w: cc.width, h: cc.height, draw: (cx, dx, dy, dw, dh) => cx.drawImage(cc, dx, dy, dw, dh) };
  }
  return live;
}
