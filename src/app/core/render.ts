import { Adjust, BASE_H, BASE_W, CellTransform, Ease, Format, Keyframe, StyleSettings, TextItem, baseSize, frameInsets, isNeutral, textFontCss } from './models';
import { CellRect, LayoutNode, computeLayout } from './layout';
import { focusOffset } from './smart-crop';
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
  adjust?: Adjust;
  /** Punto de interés (encuadre inteligente): se centra solo, sin enseñar bordes. */
  focus?: { x: number; y: number } | null;
  /** Vídeo siguiendo al sujeto: dónde está en el instante t de la historia. */
  focusAt?: ((t: number) => { x: number; y: number } | null) | null;
}

/** Zoom extra al seguir a un sujeto, para que el vídeo se pueda mover sin enseñar bordes. */
export const FOLLOW_ZOOM = 1.18;

/** Filtro de canvas para los ajustes (brillo, contraste, saturación, blanco y negro). */
export function adjustFilter(a: Adjust): string {
  const b = 1 + (a.brightness / 100) * 0.6;
  const c = 1 + (a.contrast / 100) * 0.7;
  const s = a.bw ? 0 : Math.max(0, 1 + a.saturation / 100);
  return `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)}) saturate(${s.toFixed(3)})`;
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
  /** Textos y emojis, encima de todo. */
  texts?: TextItem[];
  /** Escenas (si hay más de una): cada una con su diseño desde un segundo. */
  segments?: SceneSegment[];
  /** Fotos libres encima del collage (su dibujo va en drawables con la clave «stk:<id>»). */
  stickers?: { id: string; x: number; y: number; w: number; rotation: number; shadow: boolean; el?: HTMLImageElement; file?: Blob }[];
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

export interface TextLayout {
  lines: string[];
  widths: number[];
  lineH: number;
  /** Caja completa (con el relleno de la caja de color), en px del lienzo. */
  w: number;
  h: number;
  pad: number;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Mide un texto a `px` de tamaño de letra. */
export function layoutText(t: TextItem, px: number, ctx?: Ctx2D): TextLayout {
  const c = ctx ?? (measureCtx ??= document.createElement('canvas').getContext('2d')!);
  c.save();
  c.font = textFontCss(t, px);
  const lines = (t.text || ' ').split('\n');
  const widths = lines.map((l) => c.measureText(l || ' ').width);
  c.restore();
  const lineH = px * (t.font === 'display' ? 1.05 : 1.22);
  const pad = t.style === 'box' ? px * 0.4 : px * 0.12;
  return { lines, widths, lineH, w: Math.max(...widths) + pad * 2, h: lineH * lines.length + pad * 2 - (lineH - px) * 0.3, pad };
}

function drawText(ctx: Ctx2D, t: TextItem, W: number, H: number, k: number) {
  const px = t.size * k;
  if (px < 1) return;
  const L = layoutText(t, px, ctx);
  ctx.save();
  ctx.translate(t.x * W, t.y * H);
  ctx.rotate(t.rotation);
  ctx.font = textFontCss(t, px);
  ctx.textBaseline = 'middle';
  ctx.textAlign = t.align;
  const left = -L.w / 2;
  if (t.style === 'box') {
    ctx.fillStyle = t.boxColor;
    ctx.beginPath();
    roundRectPath(ctx, left, -L.h / 2, L.w, L.h, px * 0.35);
    ctx.fill();
  }
  const ax = t.align === 'left' ? left + L.pad : t.align === 'right' ? -left - L.pad : 0;
  const top = -((L.lines.length - 1) * L.lineH) / 2;
  if (t.style === 'shadow') {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = px * 0.25;
    ctx.shadowOffsetY = px * 0.06;
  }
  L.lines.forEach((line, i) => {
    const y = top + i * L.lineH;
    if (t.style === 'outline') {
      ctx.lineJoin = 'round';
      ctx.lineWidth = px * 0.14;
      ctx.strokeStyle = t.boxColor;
      ctx.strokeText(line, ax, y);
    }
    ctx.fillStyle = t.color;
    ctx.fillText(line, ax, y);
  });
  ctx.restore();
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
  const area = contentArea(s, scene.format);
  if (scene.creative) return creativeCells(scene.creative, scene.items.length, area, s.gap);
  return sceneCells(scene).map((c) => {
    const poly = maskPoly(s.shape ?? 'rect', c);
    return poly ? { slot: c.slot, poly, ...polyBBox(poly) } : c;
  });
}

/** Zona de las fotos en la base: el lienzo menos el margen y el marco. */
export function contentArea(style: StyleSettings, format?: Format) {
  const p = style.padding;
  const B = baseSize(format);
  const f = frameInsets(style, B);
  return { x: p + f.l, y: p + f.t, w: B.w - 2 * p - f.l - f.r, h: B.h - 2 * p - f.t - f.b };
}

export function layoutAtBase(layout: LayoutNode, style: StyleSettings, format?: Format) {
  return computeLayout(layout, contentArea(style, format), style.gap);
}

/** Marco: polaroid (borde ancho, más abajo) o líneas finas alrededor de las fotos. */
function drawFrame(ctx: Ctx2D, W: number, H: number, style: StyleSettings, format: Format | undefined, k: number, under: boolean) {
  const kind = style.frame ?? 'none';
  if (kind === 'none') return;
  const color = style.frameColor || (kind === 'polaroid' ? '#fbfaf7' : '#ffffff');
  const a = contentArea(style, format);
  if (kind === 'polaroid') {
    if (!under) return;
    // Todo el lienzo del color del papel, menos la zona de las fotos.
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.rect(a.x * k, a.y * k, a.w * k, a.h * k);
    ctx.fill('evenodd');
    ctx.restore();
    return;
  }
  if (under) return;
  const u = Math.min(W, H);
  const inset = u * 0.035;
  const lw = Math.max(1, u * 0.004);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
  if (kind === 'double') {
    const i2 = inset + lw * 3.5;
    ctx.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2);
  }
  ctx.restore();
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

/** Duración de las transiciones entre escenas (segundos). */
export const TRANSITION_S = 0.7;

export type TransitionKind = 'cut' | 'fade' | 'morph';

/**
 * Escena de una historia: un diseño que empieza en `start`. Todas usan las mismas fotos;
 * con `focus`, la escena muestra solo esa foto a pantalla completa.
 */
export interface SceneSegment {
  start: number;
  layout: LayoutNode;
  presetId: string;
  creative: CreativeLayout | null;
  focus: string | null;
  /** Cómo se entra en esta escena desde la anterior. */
  transition: TransitionKind;
}

/** La escena «plana» que corresponde a un segmento. */
export function segmentScene(scene: Scene, seg: SceneSegment): Scene {
  if (seg.focus) {
    const it = scene.items.find((i) => i.id === seg.focus);
    if (it) return { ...scene, segments: undefined, layout: { kind: 'leaf', slot: 0 }, creative: null, items: [it] };
  }
  return { ...scene, segments: undefined, layout: seg.layout, creative: seg.creative };
}

/** Qué se ve en el instante t: una escena, o el paso de una a otra (p de 0 a 1). */
export function sceneMoment(scene: Scene, time: number): { a: Scene; b?: Scene; p: number; kind: TransitionKind } {
  const segs = scene.segments;
  if (!segs || segs.length < 2) return { a: scene, p: 0, kind: 'cut' };
  let i = 0;
  for (let j = 1; j < segs.length; j++) if (time >= segs[j].start) i = j;
  const cur = segmentScene(scene, segs[i]);
  const seg = segs[i];
  if (i > 0 && seg.transition !== 'cut' && time < seg.start + TRANSITION_S) {
    const p = Math.max(0, (time - seg.start) / TRANSITION_S);
    return { a: segmentScene(scene, segs[i - 1]), b: cur, p, kind: seg.transition };
  }
  return { a: cur, p: 0, kind: 'cut' };
}

function smooth(p: number) {
  return p * p * (3 - 2 * p);
}

/** Dibuja una foto o vídeo dentro de una celda ya recortada (clip). */
function drawMedia(ctx: Ctx2D, item: SceneItem, d: Drawable, x: number, y: number, w: number, h: number, time: number, W: number, H: number) {
  const t = transformAt(item, time);
  const follow = item.focusAt ? item.focusAt(time) : null;
  const base = Math.max(w / d.w, h / d.h) * t.scale * (follow ? FOLLOW_ZOOM : 1);
  const dw = d.w * base;
  const dh = d.h * base;
  const auto = focusOffset(follow ?? item.focus, w, h, dw, dh);
  ctx.translate(x + w / 2 + (t.x + auto.x) * w, y + h / 2 + (t.y + auto.y) * h);
  ctx.rotate(t.rotation);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const adj = isNeutral(item.adjust) ? null : item.adjust!;
  if (adj) ctx.filter = adjustFilter(adj);
  d.draw(ctx, -dw / 2, -dh / 2, dw, dh);
  if (adj) {
    ctx.filter = 'none';
    if (adj.warmth && !adj.bw) {
      // Calidez: un velo naranja (o azul) con fusión de luz suave, solo dentro de la celda.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'soft-light';
      const k2 = Math.abs(adj.warmth) / 100;
      ctx.fillStyle = adj.warmth > 0 ? `rgba(255,138,30,${(k2 * 0.55).toFixed(3)})` : `rgba(40,120,255,${(k2 * 0.55).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

function drawUnder(ctx: Ctx2D, W: number, H: number, scene: Scene, drawables: Map<string, Drawable | null>, k: number) {
  const { style } = scene;
  const blurId = style.blurSourceId ?? scene.items[0]?.id;
  drawBackground(ctx, W, H, style, blurId ? (drawables.get(blurId) ?? null) : null);
  drawFrame(ctx, W, H, style, scene.format, k, true);
  const masked = !scene.creative && (style.shape ?? 'rect') !== 'rect';
  if (style.gapColor && !masked && scene.items.length > 1) {
    // Color de la separación: rellena la zona de las fotos; los huecos lo dejan ver.
    const a = contentArea(style, scene.format);
    ctx.fillStyle = style.gapColor;
    ctx.beginPath();
    roundRectPath(ctx, a.x * k, a.y * k, a.w * k, a.h * k, style.padding > 0 ? style.radius * k : 0);
    ctx.fill();
  }
}

/** Fondo, celdas y marco de una escena (sin los textos). */
function drawCells(ctx: Ctx2D, W: number, H: number, scene: Scene, drawables: Map<string, Drawable | null>, placeholder: boolean, time: number, k: number) {
  const { style } = scene;
  drawUnder(ctx, W, H, scene, drawables, k);
  for (const cell of sceneGeometry(scene)) {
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
    } else {
      drawMedia(ctx, item, d, x, y, w, h, time, W, H);
    }
    ctx.restore();
  }
  drawFrame(ctx, W, H, style, scene.format, k, false);
}

/** Transición «movimiento»: cada foto viaja de su hueco en una escena a su hueco en la otra. */
function drawMorph(ctx: Ctx2D, W: number, H: number, a: Scene, b: Scene, p: number, drawables: Map<string, Drawable | null>, time: number, k: number) {
  const e = smooth(p);
  drawUnder(ctx, W, H, b, drawables, k);
  const rectOf = (s: Scene) => {
    const m = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const c of sceneGeometry(s)) {
      const it = s.items[c.slot];
      if (it) m.set(it.id, { x: c.x, y: c.y, w: c.w, h: c.h });
    }
    return m;
  };
  const ra = rectOf(a);
  const rb = rectOf(b);
  const items = new Map<string, SceneItem>();
  [...a.items, ...b.items].forEach((i) => items.set(i.id, i));
  const lerp = (u: number, v: number) => u + (v - u) * e;
  // Primero las que desaparecen o aparecen (debajo), luego las que viajan.
  const order = [...items.keys()].sort((x, y) => Number(ra.has(x) && rb.has(x)) - Number(ra.has(y) && rb.has(y)));
  for (const id of order) {
    const it = items.get(id)!;
    const d = drawables.get(id);
    if (!d) continue;
    const A = ra.get(id);
    const B = rb.get(id);
    let r: { x: number; y: number; w: number; h: number };
    let alpha = 1;
    if (A && B) {
      r = { x: lerp(A.x, B.x), y: lerp(A.y, B.y), w: lerp(A.w, B.w), h: lerp(A.h, B.h) };
    } else if (B) {
      // Aparece creciendo desde el centro de su hueco.
      const s = 0.6 + 0.4 * e;
      r = { x: B.x + (B.w * (1 - s)) / 2, y: B.y + (B.h * (1 - s)) / 2, w: B.w * s, h: B.h * s };
      alpha = e;
    } else {
      r = A!;
      alpha = 1 - e;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    const x = r.x * k;
    const y = r.y * k;
    const w = r.w * k;
    const h = r.h * k;
    if (w < 1 || h < 1) {
      ctx.restore();
      continue;
    }
    ctx.beginPath();
    roundRectPath(ctx, x, y, w, h, b.style.radius * k);
    ctx.clip();
    drawMedia(ctx, it, d, x, y, w, h, time, W, H);
    ctx.restore();
  }
  drawFrame(ctx, W, H, b.style, b.format, k, false);
}

/**
 * Pinta la escena en un canvas de W×H píxeles. Lo usan la vista previa y la exportación.
 * Con escenas, pinta la que toca en `time` (o la transición entre dos).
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
  const m = sceneMoment(scene, time);
  if (!m.b) {
    drawCells(ctx, W, H, m.a, drawables, placeholder, time, k);
  } else if (m.kind === 'fade') {
    drawCells(ctx, W, H, m.a, drawables, placeholder, time, k);
    ctx.save();
    ctx.globalAlpha = smooth(m.p);
    drawCells(ctx, W, H, m.b, drawables, placeholder, time, k);
    ctx.restore();
  } else {
    drawMorph(ctx, W, H, m.a, m.b, m.p, drawables, time, k);
  }
  for (const s of scene.stickers ?? []) {
    const d = drawables.get('stk:' + s.id) ?? (s.el ? elementDrawable(s.el) : null);
    if (!d) continue;
    const w = s.w * k;
    const h = (w * d.h) / d.w;
    ctx.save();
    ctx.translate(s.x * W, s.y * H);
    ctx.rotate(s.rotation);
    if (s.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = w * 0.05;
      ctx.shadowOffsetY = w * 0.02;
    }
    d.draw(ctx, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  for (const t of scene.texts ?? []) drawText(ctx, t, W, H, k);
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
