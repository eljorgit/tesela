/**
 * Pegatinas y marcos con hueco: de SVG a un lienzo listo para pintar.
 * - Los textos del SVG se quitan y se pintan aparte con las fuentes de la app (y así se pueden cambiar).
 * - El color principal (y el segundo) se cambia sustituyendo esos colores en el dibujo.
 * - Las pegatinas llevan borde blanco y sombra, como recortadas.
 * - Los marcos con hueco llevan dentro la foto elegida, recortada a la forma del hueco.
 */
import { HOLDERS, HolderDef, holePath } from './holders';
import { tr } from './i18n';
import { STICKERS, StickerDef } from './stickers';

export interface SvgText {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  font: string;
  weight: string;
  size: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  spacing?: number;
  rotate?: [number, number, number];
  opacity?: number;
  content: string;
}

const attr = (s: string, name: string) => s.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

function decode(t: string) {
  return t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
}

/** Separa los textos del dibujo. */
export function splitTexts(svg: string): { art: string; texts: SvgText[] } {
  const texts: SvgText[] = [];
  const art = svg.replace(/<text([^>]*)>([^<]*)<\/text>/g, (_m, a: string, content: string) => {
    const rot = attr(a, 'transform')?.match(/rotate\(([-\d.]+)[ ,]+([-\d.]+)[ ,]+([-\d.]+)\)/);
    texts.push({
      x: +(attr(a, 'x') ?? 0),
      y: +(attr(a, 'y') ?? 0),
      anchor: (attr(a, 'text-anchor') as SvgText['anchor']) ?? 'start',
      font: attr(a, 'font-family') ?? 'Inter',
      weight: attr(a, 'font-weight') ?? '400',
      size: +(attr(a, 'font-size') ?? 16),
      fill: attr(a, 'fill') ?? '#000000',
      stroke: attr(a, 'stroke'),
      strokeWidth: attr(a, 'stroke-width') ? +attr(a, 'stroke-width')! : undefined,
      spacing: attr(a, 'letter-spacing') ? +attr(a, 'letter-spacing')! : undefined,
      opacity: attr(a, 'opacity') ? +attr(a, 'opacity')! : undefined,
      rotate: rot ? [+rot[1], +rot[2], +rot[3]] : undefined,
      // Los textos de ejemplo (postal, portada de revista…) salen en el idioma de la página.
      content: tr(decode(content)),
    });
    return '';
  });
  return { art, texts };
}

/** Colores del dibujo, en orden de aparición (el primero es el principal). */
export function colorsOf(svg: string): string[] {
  const out: string[] = [];
  for (const m of svg.matchAll(/(?:fill|stroke|stop-color|flood-color)="(#[0-9a-fA-F]{6})"/g)) {
    const c = m[1].toLowerCase();
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

function recolor(s: string, from: string | undefined, to: string | undefined) {
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return s;
  return s.replace(new RegExp(from, 'gi'), to);
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function svgImage(svg: string): Promise<HTMLImageElement> {
  let p = imgCache.get(svg);
  if (!p) {
    p = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    imgCache.set(svg, p);
    if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value!);
  }
  return p;
}

async function loadFonts(texts: SvgText[]) {
  if (!document.fonts) return;
  // Como mucho un momento: si la letra tarda (primera visita), el marco sale ya con otra
  // y se vuelve a pintar con la suya en cuanto llega (ver «loadingdone» en el editor).
  const all = Promise.all(texts.map((t) => document.fonts.load(`${t.weight} ${t.size}px "${t.font}"`, t.content).catch(() => undefined)));
  await Promise.race([all, new Promise((r) => setTimeout(r, 500))]);
}

function drawTexts(ctx: CanvasRenderingContext2D, texts: SvgText[], k: number, maxRoom = Infinity) {
  for (const t of texts) {
    if (!t.content) continue;
    ctx.save();
    if (t.rotate) {
      const [a, cx, cy] = t.rotate;
      ctx.translate(cx * k, cy * k);
      ctx.rotate((a * Math.PI) / 180);
      ctx.translate(-cx * k, -cy * k);
    }
    ctx.globalAlpha = t.opacity ?? 1;
    ctx.textAlign = t.anchor === 'middle' ? 'center' : t.anchor === 'end' ? 'right' : 'left';
    ctx.textBaseline = 'alphabetic';
    if (t.spacing && 'letterSpacing' in ctx) (ctx as any).letterSpacing = `${t.spacing * k}px`;
    // Un texto largo se hace más pequeño hasta caber en el marco (sin cortarse por los lados).
    const W = ctx.canvas.width;
    const x = t.x * k;
    const pad = W * 0.04;
    const room = Math.min(maxRoom, t.rotate ? Infinity : t.anchor === 'middle' ? 2 * Math.min(x, W - x) - 2 * pad : t.anchor === 'end' ? x - pad : W - x - pad);
    let size = t.size * k;
    ctx.font = `${t.weight} ${size.toFixed(1)}px "${t.font}", Inter, sans-serif`;
    const wide = ctx.measureText(t.content).width;
    if (room > 0 && wide > room) {
      size = Math.max(size * 0.35, (size * room) / wide);
      ctx.font = `${t.weight} ${size.toFixed(1)}px "${t.font}", Inter, sans-serif`;
    }
    if (t.stroke && t.stroke !== 'none') {
      ctx.strokeStyle = t.stroke;
      ctx.lineWidth = (t.strokeWidth ?? 1) * k * 2;
      ctx.lineJoin = 'round';
      ctx.strokeText(t.content, t.x * k, t.y * k);
    }
    ctx.fillStyle = t.fill;
    ctx.fillText(t.content, t.x * k, t.y * k);
    ctx.restore();
  }
}

export interface DecorOptions {
  color?: string | null;
  color2?: string | null;
  texts?: (string | null)[] | null;
  /** Sin brillo, reflejo ni sombras. */
  plain?: boolean;
}

function applyOptions(svg: string, texts: SvgText[], o: DecorOptions) {
  const cols = colorsOf(svg + texts.map((t) => ` fill="${t.fill}"`).join(''));
  const swap = (s: string) => recolor(recolor(s, cols[0], o.color ?? undefined), cols[1], o.color2 ?? undefined);
  const art = swap(svg);
  const tx = texts.map((t, i) => ({
    ...t,
    fill: swap(t.fill),
    stroke: t.stroke ? swap(t.stroke) : t.stroke,
    content: o.texts?.[i] ?? t.content,
  }));
  return { art, texts: tx };
}

const canvasCache = new Map<string, Promise<HTMLCanvasElement>>();
function cached(key: string, make: () => Promise<HTMLCanvasElement>) {
  let p = canvasCache.get(key);
  if (!p) {
    p = make();
    canvasCache.set(key, p);
    p.catch(() => canvasCache.delete(key));
    if (canvasCache.size > 120) canvasCache.delete(canvasCache.keys().next().value!);
  }
  return p;
}

/** Pegatina lista para pintar (con borde blanco troquelado y sombra). */
export function stickerCanvas(id: string, o: DecorOptions = {}): Promise<HTMLCanvasElement> {
  const def = STICKERS.find((s) => s.id === id);
  if (!def) return Promise.reject(new Error('pegatina'));
  return cached('s|' + id + '|' + JSON.stringify(o), async () => {
    const { art: raw, texts: rawT } = splitTexts(def.svg);
    const { art, texts } = applyOptions(raw, rawT, o);
    await loadFonts(texts);
    const k = 3; // 200 → 600 px
    const pad = 36;
    const S = 200 * k + pad * 2;
    const a = document.createElement('canvas');
    a.width = a.height = S;
    const actx = a.getContext('2d')!;
    actx.translate(pad, pad);
    actx.drawImage(await svgImage(art), 0, 0, 200 * k, 200 * k);
    // En una pegatina (bocadillo, cartel…) el texto cabe dentro de su dibujo, no de todo el cuadro.
    drawTexts(actx, texts, k, 200 * k * 0.72);
    // Silueta blanca engordada = borde de pegatina.
    const sil = document.createElement('canvas');
    sil.width = sil.height = S;
    const sctx = sil.getContext('2d')!;
    sctx.drawImage(a, 0, 0);
    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = '#ffffff';
    sctx.fillRect(0, 0, S, S);
    const out = document.createElement('canvas');
    out.width = out.height = S;
    const o2 = out.getContext('2d')!;
    const r = 16;
    o2.save();
    o2.shadowColor = 'rgba(0,0,0,0.35)';
    o2.shadowBlur = 18;
    o2.shadowOffsetY = 6;
    // Primero una pasada con sombra, luego el borde completo.
    o2.drawImage(sil, 0, 0);
    o2.restore();
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      o2.drawImage(sil, Math.cos(ang) * r, Math.sin(ang) * r);
    }
    o2.drawImage(a, 0, 0);
    return out;
  });
}

/** Marco con hueco: el dibujo con la foto dentro. */
export function holderCanvas(id: string, o: DecorOptions, empty: boolean): Promise<HTMLCanvasElement> {
  const def = HOLDERS.find((h) => h.id === id);
  if (!def) return Promise.reject(new Error('marco'));
  return cached('h|' + id + '|' + empty + '|' + JSON.stringify(o), async () => {
    if (def.img) {
      const im = new Image();
      im.src = new URL(def.img, document.baseURI).href;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = def.w;
      c.height = def.h;
      c.getContext('2d')!.drawImage(im, 0, 0, def.w, def.h);
      return c;
    }
    const body = o.plain ? def.body.replace(/<g class="fx">[\s\S]*$/, '') : def.body;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${def.w} ${def.h}">${body}</svg>`;
    const split = splitTexts(svg);
    const { art, texts } = applyOptions(split.art, split.texts, o);
    await loadFonts(texts);
    const k = 1400 / Math.max(def.w, def.h);
    const c = document.createElement('canvas');
    c.width = Math.round(def.w * k);
    c.height = Math.round(def.h * k);
    const ctx = c.getContext('2d')!;
    // Sin foto: el hueco en gris con «+ foto». Con foto, el hueco queda transparente y la foto
    // (o el vídeo, fotograma a fotograma) se pinta debajo al dibujar el collage.
    const hole = def.hole;
    ctx.save();
    ctx.scale(k, k);
    ctx.clip(new Path2D(holePath(hole)));
    if (empty) {
      ctx.fillStyle = '#3f3f46';
      ctx.fillRect(hole.x, hole.y, hole.w, hole.h);
      ctx.fillStyle = '#a1a1aa';
      ctx.font = `600 ${Math.min(hole.w, hole.h) * 0.09}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+ foto', hole.x + hole.w / 2, hole.y + hole.h / 2);
    }
    ctx.restore();
    ctx.drawImage(await svgImage(art), 0, 0, c.width, c.height);
    drawTexts(ctx, texts, k);
    return c;
  });
}

export function stickerDef(id: string): StickerDef | undefined {
  return STICKERS.find((s) => s.id === id);
}
export function holderDef(id: string): HolderDef | undefined {
  return HOLDERS.find((h) => h.id === id);
}

/** Miniatura para los selectores (sin textos con fuente propia: basta para elegir). */
export function thumbUrl(svg: string) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fitSvgTexts(trSvg(svg)));
}

/**
 * En la miniatura no hay fuentes de la web (sale una de serie, más ancha): un texto que no
 * cabría se ajusta a lo que queda hasta el borde del dibujo, en vez de cortarse.
 */
function fitSvgTexts(svg: string) {
  const vb = svg.match(/viewBox="([-\d.]+) [-\d.]+ ([\d.]+) [\d.]+"/);
  if (!vb) return svg;
  const x0 = +vb[1];
  const x1 = x0 + +vb[2];
  return svg.replace(/<text([^>]*)>([^<]*)<\/text>/g, (m, a: string, c: string) => {
    if (/textLength=/.test(a)) return m;
    const x = +(attr(a, 'x') ?? 0);
    const size = +(attr(a, 'font-size') ?? 16);
    const anchor = attr(a, 'text-anchor') ?? 'start';
    const room = (anchor === 'middle' ? 2 * Math.min(x - x0, x1 - x) : anchor === 'end' ? x - x0 : x1 - x) - 12;
    const est = decode(c).length * size * 0.6;
    if (room <= 0 || est <= room) return m;
    return `<text${a} textLength="${room.toFixed(0)}" lengthAdjust="spacingAndGlyphs">${c}</text>`;
  });
}

/** Los textos de un dibujo, en el idioma de la página. */
function trSvg(svg: string) {
  return svg.replace(/(<text[^>]*>)([^<]*)(<\/text>)/g, (_m, a: string, c: string, b: string) =>
    a + tr(decode(c)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + b,
  );
}
export function holderThumb(h: HolderDef) {
  if (h.img) return h.img;
  return thumbUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -8 ${h.w + 16} ${h.h + 16}"><path d="${holePath(h.hole)}" fill="#71717a"/>${h.body}</svg>`,
  );
}

/** Textos que se pueden cambiar de un marco o una pegatina (los originales). */
export function editableTexts(svg: string): string[] {
  return splitTexts(svg).texts.map((t) => t.content);
}

/** Colores principal y secundario por defecto. */
export function defaultColors(svg: string): [string | null, string | null] {
  const { art, texts } = splitTexts(svg);
  const cols = colorsOf(art + texts.map((t) => ` fill="${t.fill}"`).join(''));
  return [cols[0] ?? null, cols[1] ?? null];
}
