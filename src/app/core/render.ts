import { lang, tr } from './i18n';
import { Adjust, BASE_H, BASE_W, CellTransform, Ease, Format, Keyframe, StyleSettings, TextItem, baseSize, frameDefaultColor, frameInsets, isNeutral, slideCount, textFontCss } from './models';
import { CellRect, LayoutNode, LayoutResult, computeLayout } from './layout';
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
  /** La celda es un marco con hueco: se ve entero (con el fondo alrededor) y su foto dentro. */
  frame?: {
    el: CanvasImageSource | null;
    vw: number;
    vh: number;
    slots: { path: string; x: number; y: number; w: number; h: number; mediaId?: string; inner?: { x: number; y: number; z: number } | null; empty?: boolean }[];
    empty: boolean;
    /** Tamaño (1 = el normal), giro propio y si llena la celda. */
    size: number;
    rot: number;
    fill: boolean;
  };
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
  stickers?: {
    id: string;
    overText?: boolean;
    z?: number;
    x: number;
    y: number;
    w: number;
    rotation: number;
    shadow: boolean;
    el?: HTMLImageElement;
    file?: Blob;
    /** Marco con hueco: la foto o el vídeo (mediaId) va dentro de esta forma, debajo del dibujo. */
    mediaId?: string;
    holder?: { path: string; vw: number; vh: number; x: number; y: number; w: number; h: number };
    inner?: { x: number; y: number; z: number } | null;
    /** Qué es (foto suelta si no tiene) y su forma; el editor las usa para el recuadro de selección. */
    kind?: 'photo' | 'deco' | 'holder';
    shape?: 'rect' | 'rounded' | 'circle' | 'heart' | 'star';
    /** Huecos 2.º en adelante, con su foto. */
    more?: { path: string; x: number; y: number; w: number; h: number; mediaId?: string; inner?: { x: number; y: number; z: number } | null; empty?: boolean }[];
    /** Marco aún sin foto: en el editor se ve «+ foto» (no se exporta). */
    empty?: boolean;
  }[];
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
/** Ancho máximo de un texto antes de pasar a la línea siguiente (en la base): casi todo el lienzo
 *  (en un carrusel, la tira entera: un texto puede seguir cruzando de una diapositiva a otra). */
export function textWrapWidth(format?: Format) {
  // En un carrusel, el ancho de una diapositiva (no el de toda la tira).
  return (baseSize(format).w / slideCount(format)) * 0.9;
}

/**
 * Líneas de un texto. Además de los saltos que escribe la persona, una línea que no cabe en
 * `maxW` (píxeles) se parte entre palabras (y una palabra que no cabe sola, por letras).
 */
export function layoutText(t: TextItem, px: number, ctx?: Ctx2D, maxW?: number): TextLayout {
  const c = ctx ?? (measureCtx ??= document.createElement('canvas').getContext('2d')!);
  c.save();
  c.font = textFontCss(t, px);
  const lineH = px * (t.font === 'display' ? 1.05 : 1.22);
  const pad = t.style === 'box' ? px * 0.4 : px * 0.12;
  const room = maxW ? Math.max(px * 2, maxW - pad * 2) : Infinity;
  const fits = (s: string) => c.measureText(s).width <= room;
  const lines: string[] = [];
  for (const para of (t.text || ' ').split('\n')) {
    if (!para || fits(para)) {
      lines.push(para);
      continue;
    }
    let cur = '';
    for (const word of para.split(' ')) {
      const cand = cur ? cur + ' ' + word : word;
      if (fits(cand)) {
        cur = cand;
        continue;
      }
      if (cur) lines.push(cur);
      cur = '';
      if (fits(word)) {
        cur = word;
        continue;
      }
      // Una palabra más larga que la línea: se parte por letras.
      for (const ch of [...word]) {
        if (cur && !fits(cur + ch)) {
          lines.push(cur);
          cur = '';
        }
        cur += ch;
      }
    }
    lines.push(cur);
  }
  const widths = lines.map((l) => c.measureText(l || ' ').width);
  c.restore();
  return { lines, widths, lineH, w: Math.max(...widths) + pad * 2, h: lineH * lines.length + pad * 2 - (lineH - px) * 0.3, pad };
}

function drawText(ctx: Ctx2D, t: TextItem, W: number, H: number, k: number, wrap?: number) {
  const px = t.size * k;
  if (px < 1) return;
  const L = layoutText(t, px, ctx, wrap ? wrap * k : undefined);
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

export function elementDrawable(el: HTMLImageElement | HTMLVideoElement | ImageBitmap | HTMLCanvasElement): Drawable | null {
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
  if (scene.creative) return creativeCells(scene.creative, scene.items.length, area, s.gap, slideCount(scene.format));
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
  const area = contentArea(style, format);
  // Carrusel: cada diapositiva lleva su propio margen a los lados del corte. La rejilla se calcula
  // sobre una tira hecha solo de los interiores de las diapositivas (sin sus márgenes), con la
  // separación de siempre, y luego cada trozo se lleva a su diapositiva. Así la separación entre
  // columnas es la misma que entre filas, cada diapositiva queda centrada y una foto que cruza
  // un corte sigue cruzándolo.
  const S = slideCount(format);
  // (También con un marco alrededor —carrete, polaroid, sello—: si no, empuja las fotos sobre los cortes.)
  const Bw = baseSize(format).w;
  if (S > 1 && (style.padding > 0 || style.gap > 0 || area.x > 0.5 || area.x + area.w < Bw - 0.5)) {
    const B = baseSize(format);
    const sw = B.w / S;
    const g = style.gap;
    const inner = style.padding > 0 ? style.padding : g / 2;
    const lo = (s: number) => (s === 0 ? area.x : s * sw + inner);
    const hi = (s: number) => (s === S - 1 ? area.x + area.w : (s + 1) * sw - inner);
    // Todas las diapositivas valen lo mismo en la tira (la media de sus interiores): con un marco
    // (carrete, polaroid, sello) la primera y la última son más estrechas, y si no, las líneas del
    // diseño ya no caían en los cortes y las fotos los cruzaban. Cada trozo se estira o encoge un
    // poco al llevarlo a su diapositiva.
    let total = 0;
    for (let s = 0; s < S; s++) total += hi(s) - lo(s);
    const unit = total / S;
    const vStart: number[] = [];
    for (let s = 0; s < S; s++) vStart.push(s * unit);
    const VW = total;
    const bounds = vStart.slice(1);
    const slideOf = (x: number, end: boolean) => {
      let s = 0;
      for (let i = 1; i < S; i++) if (end ? x > vStart[i] + 0.01 : x >= vStart[i] - 0.01) s = i;
      return s;
    };
    const map = (x: number, end: boolean) => {
      const s = slideOf(x, end);
      return lo(s) + ((x - vStart[s]) * (hi(s) - lo(s))) / unit;
    };
    const r = computeLayout(layout, { x: 0, y: area.y, w: VW, h: area.h }, g);
    // Un hueco entre fotos que cae sobre un corte se convierte en el corte con su margen a cada lado.
    // (Cerca del corte basta: con varias fotos en fila, los huecos desplazan un poco las líneas
    // del diseño y el hueco ya no cae justo encima del corte, sino a unos píxeles.)
    const near = (center: number, b: number) => Math.abs(center - b) <= g * 0.75 + 0.5;
    const right = (x: number) => {
      for (let i = 0; i < bounds.length; i++) if (near(x + g / 2, bounds[i])) return hi(i);
      return map(x, true);
    };
    const left = (x: number) => {
      for (let i = 0; i < bounds.length; i++) if (near(x - g / 2, bounds[i])) return lo(i + 1);
      return map(x, false);
    };
    return {
      cells: r.cells.map((c) => {
        const x0 = left(c.x);
        const x1 = right(c.x + c.w);
        return { ...c, x: x0, w: Math.max(1, x1 - x0) };
      }),
      dividers: r.dividers.map((d) => {
        if (d.dir === 'h') {
          // La barra va en el centro de su hueco: si el hueco es un corte, en el corte.
          const i = bounds.findIndex((b) => Math.abs(d.x - b) <= g * 0.75 + 0.5);
          if (i >= 0) return { ...d, x: (i + 1) * sw };
        }
        return { ...d, x: map(d.x, false) };
      }),
    };
  }
  return computeLayout(layout, area, style.gap);
}


/** Marcos: unos van debajo de las fotos (papel, carrete, sello) y otros encima (líneas, cámara…). */
function drawFrame(ctx: Ctx2D, W: number, H: number, style: StyleSettings, format: Format | undefined, k: number, under: boolean) {
  const kind = style.frame ?? 'none';
  if (kind === 'none') return;
  const color = style.frameColor || frameDefaultColor(kind);
  const a = contentArea(style, format);
  const hole = (c: Ctx2D) => {
    c.beginPath();
    c.rect(0, 0, W, H);
    c.rect(a.x * k, a.y * k, a.w * k, a.h * k);
  };
  const n = slideCount(format);
  const sw = W / n;
  const u = Math.min(sw, H);
  ctx.save();
  if (kind === 'polaroid' || kind === 'film' || kind === 'stamp') {
    if (under) {
      if (kind === 'stamp') {
        // Fondo oscuro y el papel del sello con el borde troquelado.
        ctx.fillStyle = '#16161a';
        ctx.fillRect(0, 0, W, H);
        const r = u * 0.018;
        const m = u * 0.03;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.rect(m, m, W - 2 * m, H - 2 * m);
        ctx.fill();
        // Los agujeros, del mismo gris oscuro que el borde (no transparentes: saldrían negros).
        ctx.fillStyle = '#16161a';
        const step = r * 3;
        ctx.beginPath();
        for (let x = m; x <= W - m + 0.5; x += (W - 2 * m) / Math.round((W - 2 * m) / step)) {
          ctx.moveTo(x + r, m);
          ctx.arc(x, m, r, 0, Math.PI * 2);
          ctx.moveTo(x + r, H - m);
          ctx.arc(x, H - m, r, 0, Math.PI * 2);
        }
        for (let y = m; y <= H - m + 0.5; y += (H - 2 * m) / Math.round((H - 2 * m) / step)) {
          ctx.moveTo(m + r, y);
          ctx.arc(m, y, r, 0, Math.PI * 2);
          ctx.moveTo(W - m + r, y);
          ctx.arc(W - m, y, r, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#16161a';
        ctx.beginPath();
        ctx.rect(0, 0, W, m - r * 0.2);
        ctx.rect(0, H - m + r * 0.2, W, m);
        ctx.rect(0, 0, m - r * 0.2, H);
        ctx.rect(W - m + r * 0.2, 0, m, H);
        ctx.fill();
      } else {
        ctx.fillStyle = color;
        hole(ctx);
        ctx.fill('evenodd');
      }
    } else if (kind === 'film') {
      // Perforaciones y números del carrete a los lados.
      const bw = a.x * k;
      const hw = bw * 0.36;
      const hh = hw * 0.72;
      const gap = hh * 1.15;
      ctx.fillStyle = '#f3efe6';
      for (const cx of [bw * 0.5, W - bw * 0.5]) {
        for (let y = gap * 0.4; y < H; y += hh + gap) {
          roundRect(ctx, cx - hw / 2, y, hw, hh, hh * 0.22);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#ffb347';
      ctx.font = `700 ${(bw * 0.16).toFixed(1)}px "Space Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // El paso entre números depende de lo que miden (en un formato bajo, con H*0,25 se pisaban).
      const step = Math.max(H * 0.25, ctx.measureText('24  ▸  24A').width * 1.35);
      for (let i = 0, y = H * 0.12; y < H; i++, y += step) {
        ctx.save();
        ctx.translate(W - bw * 0.14, y);
        ctx.rotate(Math.PI / 2);
        ctx.fillText(`${24 + i}  ▸  ${24 + i}A`, 0, 0);
        ctx.restore();
      }
    } else if (kind === 'stamp') {
      ctx.fillStyle = '#2b2b2b';
      ctx.globalAlpha = 0.75;
      const by = H - u * 0.057;
      ctx.font = `700 ${(u * 0.024).toFixed(1)}px "Space Mono", monospace`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('50c', W - a.x * k, by);
      ctx.textAlign = 'left';
      ctx.font = `700 ${(u * 0.02).toFixed(1)}px Inter, sans-serif`;
      ctx.fillText('T E S E L A', a.x * k, by);
    }
    ctx.restore();
    return;
  }
  if (under) {
    ctx.restore();
    return;
  }
  // Marcos de encima: uno por diapositiva en un carrusel.
  // Con margen, el marco va alrededor de las fotos (no en el margen): así sus letreros no quedan
  // medio fuera ni se pierden sobre un margen del mismo color.
  const p = Math.min(style.padding * k, sw * 0.3, H * 0.3);
  for (let s = 0; s < n; s++) {
    ctx.save();
    ctx.translate(s * sw + p, p);
    drawOverlayFrame(ctx, kind, sw - 2 * p, H - 2 * p, Math.min(sw - 2 * p, H - 2 * p), color);
    ctx.restore();
  }
  ctx.restore();
}

function roundRect(c: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function drawOverlayFrame(ctx: Ctx2D, kind: string, W: number, H: number, u: number, color: string) {
  const lw = Math.max(1, u * 0.004);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  if (kind === 'line' || kind === 'double') {
    const inset = u * 0.035;
    ctx.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset);
    if (kind === 'double') {
      const i2 = inset + lw * 3.5;
      ctx.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2);
    }
  } else if (kind === 'stitch') {
    const inset = u * 0.04;
    ctx.lineWidth = lw * 1.4;
    ctx.setLineDash([u * 0.022, u * 0.014]);
    ctx.lineCap = 'round';
    roundRect(ctx, inset, inset, W - 2 * inset, H - 2 * inset, u * 0.03);
    ctx.stroke();
  } else if (kind === 'neon') {
    const inset = u * 0.045;
    ctx.lineWidth = lw * 2.2;
    ctx.shadowColor = color;
    for (const blur of [u * 0.05, u * 0.02, 0]) {
      ctx.shadowBlur = blur;
      roundRect(ctx, inset, inset, W - 2 * inset, H - 2 * inset, u * 0.04);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = lw * 0.7;
    roundRect(ctx, inset, inset, W - 2 * inset, H - 2 * inset, u * 0.04);
    ctx.stroke();
  } else if (kind === 'camera') {
    // Visor: esquinas, REC, batería y centro.
    const m = u * 0.06;
    const L = u * 0.09;
    ctx.lineWidth = lw * 1.6;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (const [x, y, dx, dy] of [
      [m, m, 1, 1],
      [W - m, m, -1, 1],
      [m, H - m, 1, -1],
      [W - m, H - m, -1, -1],
    ]) {
      ctx.moveTo(x, y + dy * L);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * L, y);
    }
    ctx.stroke();
    const c = u * 0.035;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(W / 2 - c, H / 2);
    ctx.lineTo(W / 2 + c, H / 2);
    ctx.moveTo(W / 2, H / 2 - c);
    ctx.lineTo(W / 2, H / 2 + c);
    ctx.stroke();
    const fs = u * 0.04;
    ctx.font = `700 ${fs.toFixed(1)}px "Space Mono", monospace`;
    ctx.textBaseline = 'middle';
    const ty = m + L * 0.55;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(m + L * 0.45, ty, fs * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.fillText('REC', m + L * 0.45 + fs * 0.6, ty);
    // Batería
    const bw = fs * 1.6;
    const bh = fs * 0.8;
    const bx = W - m - L * 0.35 - bw;
    ctx.lineWidth = lw;
    ctx.strokeRect(bx, ty - bh / 2, bw, bh);
    ctx.fillRect(bx + bw, ty - bh * 0.2, bh * 0.15, bh * 0.4);
    ctx.fillRect(bx + lw * 2, ty - bh / 2 + lw * 2, (bw - lw * 4) * 0.7, bh - lw * 4);
    ctx.textAlign = 'right';
    ctx.fillText('4K · 60', bx - fs * 0.5, ty);
    ctx.textAlign = 'left';
    ctx.fillText('00:00:12:08', m + L * 0.45, H - m - L * 0.55);
  } else if (kind === 'vhs') {
    const fs = u * 0.05;
    ctx.font = `700 ${fs.toFixed(1)}px "Space Mono", monospace`;
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = fs * 0.3;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText('PLAY ▶', u * 0.07, u * 0.11);
    ctx.textAlign = 'right';
    ctx.fillText('SP', W - u * 0.07, u * 0.11);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = fs * 0.5;
    const d = new Date();
    const mon = (lang() === 'en' ? ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] : ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'])[d.getMonth()];
    ctx.fillText(`${mon} ${String(d.getDate()).padStart(2, '0')} ${d.getFullYear()}`, W - u * 0.07, H - u * 0.08);
    ctx.textAlign = 'left';
    ctx.fillText('AM 10:24', u * 0.07, H - u * 0.08);
  } else if (kind === 'tape') {
    // Cinta adhesiva en las esquinas, algo transparente.
    const tw = u * 0.2;
    const th = u * 0.06;
    ctx.globalAlpha = 0.82;
    for (const [x, y, rot] of [
      [u * 0.075, u * 0.075, -Math.PI / 4],
      [W - u * 0.075, u * 0.075, Math.PI / 4],
      [u * 0.075, H - u * 0.075, Math.PI / 4],
      [W - u * 0.075, H - u * 0.075, -Math.PI / 4],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = color;
      ctx.beginPath();
      // Bordes rasgados en los extremos.
      const z = th / 6;
      ctx.moveTo(-tw / 2, -th / 2);
      ctx.lineTo(tw / 2, -th / 2);
      for (let i = 0; i <= 6; i++) ctx.lineTo(tw / 2 + (i % 2 ? z : -z * 0.3), -th / 2 + i * z);
      ctx.lineTo(-tw / 2, th / 2);
      for (let i = 6; i >= 0; i--) ctx.lineTo(-tw / 2 + (i % 2 ? -z : z * 0.3), -th / 2 + i * z);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-tw / 2, -th / 2, tw, th * 0.35);
      ctx.globalAlpha = 0.82;
      ctx.restore();
    }
  }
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

/**
 * Lo que dura la transición de entrada de la escena i: 0,7 s, o menos si la escena es más corta
 * (así siempre queda un rato en que se ve entera, y es ahí donde se edita).
 */
export function transitionLen(segs: { start: number }[], i: number): number {
  const next = segs[i + 1];
  return next ? Math.max(0.1, Math.min(TRANSITION_S, (next.start - segs[i].start) * 0.6)) : TRANSITION_S;
}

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
  /** Forma de las celdas de esta escena (si no, la de la historia). */
  shape?: StyleSettings['shape'];
}

/** La escena «plana» que corresponde a un segmento. */
export function segmentScene(scene: Scene, seg: SceneSegment): Scene {
  if (seg.focus) {
    const it = scene.items.find((i) => i.id === seg.focus);
    if (it) return { ...scene, segments: undefined, layout: { kind: 'leaf', slot: 0 }, creative: null, items: [it] };
  }
  const style = seg.shape !== undefined ? { ...scene.style, shape: seg.shape } : scene.style;
  return { ...scene, segments: undefined, layout: seg.layout, creative: seg.creative, style };
}

/** Qué se ve en el instante t: una escena, o el paso de una a otra (p de 0 a 1). */
export function sceneMoment(scene: Scene, time: number): { a: Scene; b?: Scene; p: number; kind: TransitionKind } {
  const segs = scene.segments;
  if (!segs || segs.length < 2) return { a: scene, p: 0, kind: 'cut' };
  let i = 0;
  for (let j = 1; j < segs.length; j++) if (time >= segs[j].start) i = j;
  const cur = segmentScene(scene, segs[i]);
  const seg = segs[i];
  const len = transitionLen(segs, i);
  if (i > 0 && seg.transition !== 'cut' && time < seg.start + len) {
    const p = Math.max(0, (time - seg.start) / len);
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
  // Girada, la foto sigue cubriendo la celda entera (sin esquinas vacías), y sin saltos al pasar de 45°.
  const base = coverScale(w, h, d.w, d.h, t.rotation) * t.scale * (follow ? FOLLOW_ZOOM : 1);
  const dw = d.w * base;
  const dh = d.h * base;
  const auto = focusOffset(follow ?? item.focus, w, h, dw, dh, t.rotation);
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
    const S = slideCount(scene.format);
    if (S > 1 && style.padding > 0) {
      // Carrusel con margen en cada diapositiva: el color va solo dentro de cada una (los márgenes, con el fondo).
      const sw = baseSize(scene.format).w / S;
      for (let s = 0; s < S; s++) {
        const lo = s === 0 ? a.x : s * sw + style.padding;
        const hi = s === S - 1 ? a.x + a.w : (s + 1) * sw - style.padding;
        roundRectPath(ctx, lo * k, a.y * k, (hi - lo) * k, a.h * k, style.radius * k);
        ctx.fill();
      }
      // Fotos que cruzan un corte: entre ellas, el hueco también lleva el color (no el fondo del margen).
      const cells = layoutAtBase(scene.layout, style, scene.format).cells;
      for (let s = 1; s < S; s++) {
        const cut = s * sw;
        const across = cells.filter((c) => c.x < cut - style.padding - 0.5 && c.x + c.w > cut + style.padding + 0.5);
        if (across.length < 2) continue;
        const y0 = Math.min(...across.map((c) => c.y));
        const y1 = Math.max(...across.map((c) => c.y + c.h));
        ctx.fillRect(Math.floor((cut - style.padding) * k) - 1, y0 * k, Math.ceil(2 * style.padding * k) + 2, (y1 - y0) * k); // (1 px de más por lado: sin rayas de unión)
      }
    } else {
      roundRectPath(ctx, a.x * k, a.y * k, a.w * k, a.h * k, style.padding > 0 ? style.radius * k : 0);
      ctx.fill();
    }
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
    } else if (!style.gap && !style.radius) {
      // Sin separación, las celdas se tocan: se ajustan a píxeles enteros (solapando como mucho 1 px)
      // para que no asome una línea finita del fondo entre fotos.
      const x0 = Math.floor(x), y0 = Math.floor(y);
      ctx.beginPath();
      ctx.rect(x0, y0, Math.ceil(x + w) - x0, Math.ceil(y + h) - y0);
    } else {
      roundRectPath(ctx, x, y, w, h, style.radius * k);
    }
    ctx.clip();
    if (item?.frame) {
      drawFrameCell(ctx, item, item.frame, x, y, w, h, drawables, placeholder);
      ctx.restore();
      continue;
    }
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

/** Un marco dentro de una celda: cabe entero (con el zoom de la celda) y lleva su foto en el hueco. */
function drawFrameCell(
  ctx: Ctx2D,
  item: SceneItem,
  f: NonNullable<SceneItem['frame']>,
  x: number,
  y: number,
  w: number,
  h: number,
  drawables: Map<string, Drawable | null>,
  placeholder: boolean,
) {
  const t = item.transform;
  const base = f.fill ? Math.max(w / f.vw, h / f.vh) : Math.min(w / f.vw, h / f.vh) * 0.92;
  const fit = base * f.size * (t.scale || 1);
  const fw = f.vw * fit;
  const fh = f.vh * fit;
  const cx = x + w / 2 + (t.x || 0) * w;
  const cy = y + h / 2 + (t.y || 0) * h;
  const rot = f.rot + (t.rotation || 0);
  // Todo el marco (fotos y dibujo) gira y escala alrededor de su centro.
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  ctx.translate(-cx, -cy);
  const fx = cx - fw / 2;
  const fy = cy - fh / 2;
  for (const ho of f.slots) {
    const hm = ho.mediaId ? drawables.get(ho.mediaId) : null;
    // Cada hueco vacío: «+ foto» o transparente, según ese hueco.
    if (!hm && !((ho.empty ?? f.empty) && placeholder)) continue;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.scale(fit, fit);
    ctx.clip(new Path2D(ho.path));
    if (hm) {
      const inn = ho.inner ?? { x: 0, y: 0, z: 1 };
      const sc = Math.max(ho.w / hm.w, ho.h / hm.h) * Math.max(1, inn.z);
      const dw = hm.w * sc;
      const dh = hm.h * sc;
      hm.draw(ctx, ho.x + (ho.w - dw) / 2 + (inn.x * (dw - ho.w)) / 2, ho.y + (ho.h - dh) / 2 + (inn.y * (dh - ho.h)) / 2, dw, dh);
    } else {
      ctx.fillStyle = 'rgba(63,63,70,0.85)';
      ctx.fillRect(ho.x, ho.y, ho.w, ho.h);
    }
    ctx.restore();
  }
  if (f.el) ctx.drawImage(f.el, fx, fy, fw, fh);
}

const RECT_POLY: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Reparte n puntos a lo largo del contorno, empezando por el más cercano a la esquina de arriba a la izquierda. */
function resamplePoly(p: [number, number][], n: number): [number, number][] {
  let k = 0;
  p.forEach(([x, y], i) => {
    if (x + y < p[k][0] + p[k][1]) k = i;
  });
  const q = [...p.slice(k), ...p.slice(0, k)];
  const segs = q.map((pt, i) => {
    const nx = q[(i + 1) % q.length];
    return Math.hypot(nx[0] - pt[0], nx[1] - pt[1]);
  });
  const total = segs.reduce((a, b) => a + b, 0) || 1;
  const out: [number, number][] = [];
  let i = 0;
  let acc = 0;
  for (let j = 0; j < n; j++) {
    const d = (j / n) * total;
    while (i < q.length - 1 && acc + segs[i] < d) acc += segs[i++];
    const t = segs[i] ? (d - acc) / segs[i] : 0;
    const a = q[i];
    const b = q[(i + 1) % q.length];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function lerpPoly(a: [number, number][], b: [number, number][], e: number): [number, number][] {
  const n = 96;
  const ra = resamplePoly(a, n);
  const rb = resamplePoly(b, n);
  return ra.map(([x, y], i) => [x + (rb[i][0] - x) * e, y + (rb[i][1] - y) * e]);
}

/** Transición «movimiento»: cada foto viaja de su hueco en una escena a su hueco en la otra. */
function drawMorph(ctx: Ctx2D, W: number, H: number, a: Scene, b: Scene, p: number, drawables: Map<string, Drawable | null>, time: number, k: number) {
  const e = smooth(p);
  drawUnder(ctx, W, H, b, drawables, k);
  const rectOf = (s: Scene) => {
    const m = new Map<string, { x: number; y: number; w: number; h: number; poly?: [number, number][] }>();
    for (const c of sceneGeometry(s)) {
      const it = s.items[c.slot];
      // La forma (corazón, círculo…) se guarda relativa a su hueco, para llevarla durante el viaje.
      const poly = c.poly ? c.poly.map(([px, py]) => [(px - c.x) / (c.w || 1), (py - c.y) / (c.h || 1)] as [number, number]) : undefined;
      if (it) m.set(it.id, { x: c.x, y: c.y, w: c.w, h: c.h, poly });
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
    // La forma también viaja: de la de su hueco de antes a la del nuevo (sin cortarse de golpe).
    const pa = A?.poly ?? (A && B?.poly ? RECT_POLY : undefined);
    const pb = B?.poly ?? (B && A?.poly ? RECT_POLY : undefined);
    const poly = pa && pb ? lerpPoly(pa, pb, e) : (B ?? A)?.poly;
    if (poly) {
      poly.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * w, y + py * h) : ctx.moveTo(x + px * w, y + py * h)));
      ctx.closePath();
    } else roundRectPath(ctx, x, y, w, h, b.style.radius * k);
    ctx.clip();
    drawMedia(ctx, it, d, x, y, w, h, time, W, H);
    ctx.restore();
  }
  drawFrame(ctx, W, H, b.style, b.format, k, false);
}

let fadeCache: { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: Ctx2D } | null = null;
/** Un lienzo aparte del mismo tamaño, para el fundido entre escenas. */
function fadeLayer(W: number, H: number) {
  const w = Math.max(1, Math.round(W));
  const h = Math.max(1, Math.round(H));
  if (fadeCache && fadeCache.canvas.width === w && fadeCache.canvas.height === h) return fadeCache;
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  // En la página, un lienzo normal (el de fuera de pantalla recortaba las formas con bordes en escalón).
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
  } else if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(w, h);
  const ctx = canvas?.getContext('2d') as Ctx2D | null;
  if (!canvas || !ctx) return null;
  fadeCache = { canvas, ctx };
  return fadeCache;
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
    // La escena nueva se pinta entera aparte y luego se funde de una vez: si no, su fondo
    // se mezclaría por debajo de sus fotos y el centro del fundido se vería más pálido.
    const layer = fadeLayer(W, H);
    if (layer) {
      layer.ctx.setTransform(1, 0, 0, 1, 0, 0);
      layer.ctx.clearRect(0, 0, W, H);
      drawCells(layer.ctx, W, H, m.b, drawables, placeholder, time, k);
      ctx.save();
      ctx.globalAlpha = smooth(m.p);
      ctx.drawImage(layer.canvas as CanvasImageSource, 0, 0);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = smooth(m.p);
      drawCells(ctx, W, H, m.b, drawables, placeholder, time, k);
      ctx.restore();
    }
  } else {
    drawMorph(ctx, W, H, m.a, m.b, m.p, drawables, time, k);
  }
  const drawSticker = (s: NonNullable<Scene['stickers']>[number]) => {
    const d = drawables.get('stk:' + s.id) ?? (s.el ? elementDrawable(s.el) : null);
    if (!d) return;
    const w = s.w * k;
    const h = (w * d.h) / d.w;
    ctx.save();
    ctx.translate(s.x * W, s.y * H);
    ctx.rotate(s.rotation);
    const slots: { path: string; x: number; y: number; w: number; h: number; mediaId?: string; inner?: { x: number; y: number; z: number } | null; empty?: boolean }[] = s.holder
      ? [{ ...s.holder, mediaId: s.mediaId, inner: s.inner, empty: s.empty }, ...(s.more ?? [])]
      : [];
    for (const ho of slots) {
      const hm = ho.mediaId ? drawables.get(ho.mediaId) : null;
      if (!hm && !((ho.empty ?? s.empty) && placeholder)) continue;
      const hk = w / s.holder!.vw;
      ctx.save();
      ctx.translate(-w / 2, -h / 2);
      ctx.scale(hk, hk);
      ctx.clip(holePath2D(ho.path));
      if (hm) {
        // Cubre el hueco; con zoom y desplazamiento elegidos (x, y de -1 a 1 = de borde a borde).
        const inn = ho.inner ?? { x: 0, y: 0, z: 1 };
        const sc = Math.max(ho.w / hm.w, ho.h / hm.h) * Math.max(1, inn.z);
        const dw = hm.w * sc;
        const dh = hm.h * sc;
        hm.draw(ctx, ho.x + (ho.w - dw) / 2 + (inn.x * (dw - ho.w)) / 2, ho.y + (ho.h - dh) / 2 + (inn.y * (dh - ho.h)) / 2, dw, dh);
      } else {
        ctx.fillStyle = 'rgba(63,63,70,0.85)';
        ctx.fillRect(ho.x, ho.y, ho.w, ho.h);
        ctx.fillStyle = '#d4d4d8';
        ctx.font = `600 ${Math.min(ho.w, ho.h) * 0.09}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tr('+ foto'), ho.x + ho.w / 2, ho.y + ho.h / 2);
      }
      ctx.restore();
    }
    if (s.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = w * 0.05;
      ctx.shadowOffsetY = w * 0.02;
    }
    d.draw(ctx, -w / 2, -h / 2, w, h);
    ctx.restore();
  };
  // Primero las fotos y pegatinas de debajo, luego textos y emojis, y al final las que van encima de todo.
  // (Con `z`, cada capa va en su puesto, sea texto o pegatina.)
  const layers: { z: number; draw: () => void }[] = [
    ...(scene.stickers ?? []).map((s, i) => ({ z: s.z ?? (s.overText ? 2000 : 0) + i, draw: () => drawSticker(s) })),
    ...(scene.texts ?? []).map((t, i) => ({ z: t.z ?? 1000 + i, draw: () => drawText(ctx, t, W, H, k, textWrapWidth(scene.format)) })),
  ];
  layers.sort((p, q) => p.z - q.z);
  for (const l of layers) l.draw();
}

const pathCache = new Map<string, Path2D>();
function holePath2D(d: string) {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

/** Escala con la que una foto girada `rotation` cubre entera una celda w×h. */
export function coverScale(w: number, h: number, mw: number, mh: number, rotation: number) {
  const c = Math.abs(Math.cos(rotation));
  const sn = Math.abs(Math.sin(rotation));
  return Math.max((w * c + h * sn) / mw, (w * sn + h * c) / mh);
}

/** Escala que hace que el medio quepa entero en la celda (contain) respecto a cover. */
export function containScale(cell: { w: number; h: number }, media: { width: number; height: number }, rotation: number) {
  const c = Math.abs(Math.cos(rotation));
  const sn = Math.abs(Math.sin(rotation));
  const contain = Math.min(cell.w / (media.width * c + media.height * sn), cell.h / (media.width * sn + media.height * c));
  return contain / coverScale(cell.w, cell.h, media.width, media.height, rotation);
}

export const BASE_SIZE = { w: BASE_W, h: BASE_H };
