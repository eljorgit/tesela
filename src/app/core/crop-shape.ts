import { tr } from './i18n';
/**
 * Recorte y forma de una foto puesta encima: se queda con un trozo (crop) y le da forma
 * (esquinas redondas, círculo, corazón, estrella). El resultado es un lienzo listo para pintar.
 */

export type LayerShape = 'rect' | 'rounded' | 'circle' | 'heart' | 'star';

export const LAYER_SHAPES: { label: string; value: LayerShape; icon: string }[] = [
  { get label() { return tr('CROP_SHAPE.SQUARE'); }, value: 'rect', icon: 'bi-square' },
  { get label() { return tr('CROP_SHAPE.ROUNDED'); }, value: 'rounded', icon: 'bi-app' },
  { get label() { return tr('COMMON.CIRCLE'); }, value: 'circle', icon: 'bi-circle' },
  { get label() { return tr('COMMON.HEART'); }, value: 'heart', icon: 'bi-heart' },
  { get label() { return tr('COMMON.STAR'); }, value: 'star', icon: 'bi-star' },
];

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function shapePath(shape: LayerShape, w: number, h: number): Path2D {
  const p = new Path2D();
  if (shape === 'rounded') {
    const r = Math.min(w, h) * 0.08;
    p.roundRect(0, 0, w, h, r);
  } else if (shape === 'circle') {
    p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (shape === 'heart') {
    const P = (x: number, y: number): [number, number] => [w / 2 + x * w * 0.5, h * 0.52 + y * h * 0.62];
    p.moveTo(...P(0, 0.75));
    p.bezierCurveTo(...P(-0.6, 0.33), ...P(-1, 0.02), ...P(-1, -0.28));
    p.bezierCurveTo(...P(-1, -0.62), ...P(-0.72, -0.82), ...P(-0.44, -0.82));
    p.bezierCurveTo(...P(-0.22, -0.82), ...P(-0.06, -0.7), ...P(0, -0.56));
    p.bezierCurveTo(...P(0.06, -0.7), ...P(0.22, -0.82), ...P(0.44, -0.82));
    p.bezierCurveTo(...P(0.72, -0.82), ...P(1, -0.62), ...P(1, -0.28));
    p.bezierCurveTo(...P(1, 0.02), ...P(0.6, 0.33), ...P(0, 0.75));
    p.closePath();
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      const r = i % 2 ? 0.42 : 1;
      const x = w / 2 + (r * w * Math.cos(a)) / 2;
      const y = h * 0.53 + (r * h * Math.sin(a)) / 2;
      i ? p.lineTo(x, y) : p.moveTo(x, y);
    }
    p.closePath();
  } else p.rect(0, 0, w, h);
  return p;
}

/** La misma forma como trazo SVG (para el recuadro de selección del editor). */
export function shapeSvgPath(shape: LayerShape | undefined, w: number, h: number): string {
  const f = (n: number) => n.toFixed(1);
  if (shape === 'rounded') {
    const r = Math.min(w, h) * 0.08;
    return `M${f(r)} 0H${f(w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w)} ${f(r)}V${f(h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)}H${f(r)}A${f(r)} ${f(r)} 0 0 1 0 ${f(h - r)}V${f(r)}A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0Z`;
  }
  if (shape === 'circle') return `M0 ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 0 ${f(w)} ${f(h / 2)}A${f(w / 2)} ${f(h / 2)} 0 1 0 0 ${f(h / 2)}Z`;
  if (shape === 'heart') {
    const P = (x: number, y: number) => `${f(w / 2 + x * w * 0.5)} ${f(h * 0.52 + y * h * 0.62)}`;
    return (
      `M${P(0, 0.75)}C${P(-0.6, 0.33)} ${P(-1, 0.02)} ${P(-1, -0.28)}C${P(-1, -0.62)} ${P(-0.72, -0.82)} ${P(-0.44, -0.82)}` +
      `C${P(-0.22, -0.82)} ${P(-0.06, -0.7)} ${P(0, -0.56)}C${P(0.06, -0.7)} ${P(0.22, -0.82)} ${P(0.44, -0.82)}` +
      `C${P(0.72, -0.82)} ${P(1, -0.62)} ${P(1, -0.28)}C${P(1, 0.02)} ${P(0.6, 0.33)} ${P(0, 0.75)}Z`
    );
  }
  if (shape === 'star') {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      const r = i % 2 ? 0.42 : 1;
      d += `${i ? 'L' : 'M'}${f(w / 2 + (r * w * Math.cos(a)) / 2)} ${f(h * 0.53 + (r * h * Math.sin(a)) / 2)}`;
    }
    return d + 'Z';
  }
  return `M0 0H${f(w)}V${f(h)}H0Z`;
}

const cache = new Map<string, HTMLCanvasElement>();

/** Lienzo con el trozo elegido de la foto y su forma (se guarda en caché). */
export function croppedCanvas(key: string, src: HTMLImageElement, crop: CropRect | null | undefined, shape: LayerShape | undefined, maxSide = 1600): HTMLCanvasElement | null {
  const k = key + '|' + JSON.stringify(crop ?? null) + '|' + (shape ?? 'rect') + '|' + maxSide;
  let c = cache.get(k);
  if (c) return c;
  const W = src.naturalWidth;
  const H = src.naturalHeight;
  if (!W || !H) return null;
  const r = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sw = r.w * W;
  const sh = r.h * H;
  const s = Math.min(1, maxSide / Math.max(sw, sh));
  c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * s));
  c.height = Math.max(1, Math.round(sh * s));
  const ctx = c.getContext('2d')!;
  if (shape && shape !== 'rect') ctx.clip(shapePath(shape, c.width, c.height));
  ctx.drawImage(src, r.x * W, r.y * H, sw, sh, 0, 0, c.width, c.height);
  cache.set(k, c);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  return c;
}

/** Recorte centrado en un punto con una proporción dada, lo más grande posible. */
export function cropAround(fx: number, fy: number, aspect: number, imgAspect: number): CropRect {
  // aspect y imgAspect: ancho/alto. w y h en fracciones de la imagen.
  let w = 1;
  let h = imgAspect / aspect;
  if (h > 1) {
    h = 1;
    w = aspect / imgAspect;
  }
  const x = Math.min(1 - w, Math.max(0, fx - w / 2));
  const y = Math.min(1 - h, Math.max(0, fy - h / 2));
  return { x, y, w, h };
}

const boxCache = new WeakMap<HTMLImageElement, CropRect | null>();

/**
 * Recuadro de lo que se ve en una imagen con transparencia (lo recortado sin fondo), con un
 * pequeño margen. Así una foto sin fondo ocupa solo lo que hay y no el tamaño de la foto entera.
 */
export function alphaBox(img: HTMLImageElement): CropRect | null {
  if (boxCache.has(img)) return boxCache.get(img)!;
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  if (!W || !H) return null;
  const k = Math.min(1, 256 / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k));
  const h = Math.max(1, Math.round(H * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  let box: CropRect | null = null;
  if (x1 >= x0 && y1 >= y0) {
    const m = 0.02;
    const bx = Math.max(0, x0 / w - m);
    const by = Math.max(0, y0 / h - m);
    box = { x: bx, y: by, w: Math.min(1, (x1 + 1) / w + m) - bx, h: Math.min(1, (y1 + 1) / h + m) - by };
  }
  boxCache.set(img, box);
  return box;
}
