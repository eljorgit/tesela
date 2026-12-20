import { BASE_H, BASE_W, CellTransform, Ease, Format, Keyframe, StyleSettings, baseSize } from './models';
import { CellRect, LayoutNode, computeLayout } from './layout';
import { CellGeom, CreativeLayout, creativeCells, maskPoly, polyBBox } from './shapes';

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Cualquier cosa que se pueda pintar: <img>, <video>, o un fotograma decodificado. */
export interface Drawable {
  w: number;
  h: number;
  draw(ctx: Ctx2D, dx: number, dy: number, dw: number, dh: number): void;
}

export interface SceneItem {
  id: string;
  transform: CellTransform;
  keyframes?: Keyframe[];
  ease?: Ease;
}

/** Encuadre de un elemento en el instante t, interpolando entre puntos con curva suave. */
export function transformAt(item: SceneItem, t: number): CellTransform {
  const k = item.keyframes;
  if (!k || !k.length) return item.transform;
  if (t <= k[0].t) return k[0].transform;
  const last = k[k.length - 1];
  if (t >= last.t) return last.transform;
  let i = 0;
  while (i < k.length - 2 && t > k[i + 1].t) i++;
  const a = k[i];
  const b = k[i + 1];
  let u = (t - a.t) / Math.max(1e-6, b.t - a.t);
  if (item.ease !== 'linear') u = u * u * (3 - 2 * u);
  const mix = (x: number, y: number) => x + (y - x) * u;
  // El zoom se interpola en escala logarítmica para que se sienta uniforme.
  return {
    scale: Math.exp(mix(Math.log(a.transform.scale), Math.log(b.transform.scale))),
    rotation: mix(a.transform.rotation, b.transform.rotation),
    x: mix(a.transform.x, b.transform.x),
    y: mix(a.transform.y, b.transform.y),
  };
}

export interface Scene {
  layout: LayoutNode;
  /** Si hay diseño creativo, sustituye al árbol de diseño. */
  creative?: CreativeLayout | null;
  /** En el orden de los huecos (slot 0, 1, 2…). */
  items: SceneItem[];
  style: StyleSettings;
  /** Historia o post; sin él, historia 9:16. */
  format?: Format;
}

export function elementDrawable(el: HTMLImageElement | HTMLVideoElement | ImageBitmap): Drawable | null {
  let w = 0;
  let h = 0;
  if (el instanceof HTMLVideoElement) {
    if (el.readyState < 2) return null;
    w = el.videoWidth;
    h = el.videoHeight;
  } else if (el instanceof HTMLImageElement) {
    w = el.naturalWidth;
    h = el.naturalHeight;
  } else {
    w = el.width;
    h = el.height;
  }
  if (!w || !h) return null;
  return { w, h, draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(el, dx, dy, dw, dh) };
}

/** Rectángulos de las celdas en la base 1080×1920. */
export function sceneCells(scene: Scene): CellRect[] {
  return layoutAtBase(scene.layout, scene.style, scene.format).cells;
}

/** Geometría final de cada celda (rectángulo o polígono) en la base 1080×1920. */
export function sceneGeometry(scene: Scene): CellGeom[] {
  const s = scene.style;
  const p = s.padding;
  const B = baseSize(scene.format);
  const area = { x: p, y: p, w: B.w - 2 * p, h: B.h - 2 * p };
  if (scene.creative) return creativeCells(scene.creative, scene.items.length, area, s.gap);
  return sceneCells(scene).map((c) => {
    const poly = maskPoly(s.shape ?? 'rect', c);
    return poly ? { slot: c.slot, poly, ...polyBBox(poly) } : c;
  });
}

export function layoutAtBase(layout: LayoutNode, style: StyleSettings, format?: Format) {
  const p = style.padding;
  const B = baseSize(format);
  return computeLayout(layout, { x: p, y: p, w: B.w - 2 * p, h: B.h - 2 * p }, style.gap);
}

let blurCanvas: OffscreenCanvas | HTMLCanvasElement | null = null;

function getBlurCanvas(w: number, h: number) {
  if (!blurCanvas) {
    blurCanvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  }
  if (blurCanvas.width !== w || blurCanvas.height !== h) {
    blurCanvas.width = w;
    blurCanvas.height = h;
  }
  return blurCanvas;
}

function drawCover(ctx: Ctx2D, d: Drawable, x: number, y: number, w: number, h: number, inflate = 0) {
  const s = Math.max((w + inflate * 2) / d.w, (h + inflate * 2) / d.h);
  const dw = d.w * s;
  const dh = d.h * s;
  d.draw(ctx, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawBackground(ctx: Ctx2D, W: number, H: number, style: StyleSettings, blurSrc: Drawable | null) {
  if (style.background === 'blur' && blurSrc) {
    // Se desenfoca a 1/8 de tamaño (rápido) y se reescala con suavizado.
    const bw = Math.max(8, Math.round(W / 8));
    const bh = Math.max(8, Math.round(H / 8));
    const bc = getBlurCanvas(bw, bh);
    const bctx = bc.getContext('2d') as Ctx2D;
    bctx.save();
    bctx.fillStyle = '#000';
    bctx.fillRect(0, 0, bw, bh);
    if ('filter' in bctx) bctx.filter = 'blur(6px) saturate(1.15)';
    drawCover(bctx, blurSrc, 0, 0, bw, bh, 12);
    bctx.restore();
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bc, 0, 0, W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }
  if (style.background === 'gradient') {
    const g = style.gradient ?? { from: '#ff4d6d', to: '#4361ee', angle: 180 };
    const a = (g.angle * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const half = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
    const lg = ctx.createLinearGradient(W / 2 - dx * half, H / 2 - dy * half, W / 2 + dx * half, H / 2 + dy * half);
    lg.addColorStop(0, g.from);
    lg.addColorStop(1, g.to);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  ctx.fillStyle =
    style.background === 'white' ? '#ffffff' : style.background === 'color' ? style.color : '#000000';
  ctx.fillRect(0, 0, W, H);
}

function roundRectPath(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  const rr = Math.min(r, w / 2, h / 2);
  if ('roundRect' in ctx) {
    ctx.roundRect(x, y, w, h, rr);
  } else {
    (ctx as CanvasRenderingContext2D).rect(x, y, w, h);
  }
}

/**
 * Pinta la historia completa en un lienzo de W×H. La misma función se usa en la
 * vista previa y en la exportación, así lo que ves es lo que se exporta.
 */
export function renderScene(
  ctx: Ctx2D,
  W: number,
  H: number,
  scene: Scene,
  drawables: Map<string, Drawable | null>,
  placeholder = true,
  time = 0,
): void {
  const k = W / baseSize(scene.format).w;
  const { style } = scene;
  const blurId = style.blurSourceId ?? scene.items[0]?.id;
  drawBackground(ctx, W, H, style, blurId ? (drawables.get(blurId) ?? null) : null);

  const masked = !scene.creative && (style.shape ?? 'rect') !== 'rect';
  if (style.gapColor && !masked) {
    // Color de la separación: rellena la zona de las fotos; los huecos lo dejan ver.
    const p = style.padding * k;
    ctx.fillStyle = style.gapColor;
    ctx.beginPath();
    roundRectPath(ctx, p, p, W - 2 * p, H - 2 * p, p > 0 ? style.radius * k : 0);
    ctx.fill();
  }

  const cells = sceneGeometry(scene);
  for (const cell of cells) {
    const item = scene.items[cell.slot];
    const x = cell.x * k;
    const y = cell.y * k;
    const w = cell.w * k;
    const h = cell.h * k;
    if (w < 1 || h < 1) continue;
    ctx.save();
    if (cell.poly) {
      ctx.beginPath();
      cell.poly.forEach(([px, py], i) => (i ? ctx.lineTo(px * k, py * k) : ctx.moveTo(px * k, py * k)));
      ctx.closePath();
    } else {
      roundRectPath(ctx, x, y, w, h, style.radius * k);
    }
    ctx.clip();
    const d = item ? drawables.get(item.id) : null;
    if (!d) {
      if (placeholder) {
        ctx.fillStyle = '#1c1c1f';
        ctx.fillRect(x, y, w, h);
      }
      ctx.restore();
      continue;
    }
    const t = transformAt(item, time);
    const base = Math.max(w / d.w, h / d.h) * t.scale;
    const dw = d.w * base;
    const dh = d.h * base;
    ctx.translate(x + w / 2 + t.x * w, y + h / 2 + t.y * h);
    ctx.rotate(t.rotation);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    d.draw(ctx, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
}

/** Escala que hace que el medio quepa entero en la celda (contain) respecto a cover. */
export function containScale(cell: { w: number; h: number }, media: { width: number; height: number }, rotation: number) {
  const quarter = Math.round(rotation / (Math.PI / 2)) % 2 !== 0;
  const mw = quarter ? media.height : media.width;
  const mh = quarter ? media.width : media.height;
  const cover = Math.max(cell.w / media.width, cell.h / media.height);
  const contain = Math.min(cell.w / mw, cell.h / mh);
  return contain / cover;
}

export const BASE_SIZE = { w: BASE_W, h: BASE_H };
