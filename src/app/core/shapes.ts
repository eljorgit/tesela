import { tr } from './i18n';
/**
 * Formas creativas:
 *  - Máscaras por celda (círculo, corazón, estrella, hexágono, arco) sobre cualquier diseño.
 *  - Diseños especiales con celdas no rectangulares: diagonal, ondas y cristal roto.
 * Todo se describe como polígonos en la base 1080×1920.
 */
import { Rect } from './layout';

export type Pt = [number, number];
export type CellShape = 'rect' | 'circle' | 'heart' | 'star' | 'hexagon' | 'arch';
export type CreativeKind =
  | 'diagonal' | 'waves' | 'glass' | 'fan' | 'zigzag' | 'rainbow' | 'spiral' | 'diamond' | 'cross'
  | 'mosaic' | 'tilted' | 'chevron' | 'triangles' | 'rays' | 'diagonalV' | 'wavesV';

export interface CreativeLayout {
  kind: CreativeKind;
  seed: number;
}

export interface CellGeom extends Rect {
  slot: number;
  /** Si existe, la celda es este polígono (en vez del rectángulo). */
  poly?: Pt[];
}

export const CREATIVE_RANGE: Record<CreativeKind, [number, number]> = {
  diagonal: [2, 10],
  waves: [2, 10],
  glass: [3, 12],
  fan: [2, 10],
  zigzag: [2, 10],
  rainbow: [2, 7],
  spiral: [2, 10],
  mosaic: [3, 12],
  tilted: [3, 12],
  chevron: [2, 10],
  triangles: [2, 12],
  rays: [3, 12],
  diagonalV: [2, 8],
  wavesV: [2, 8],
  diamond: [5, 5],
  cross: [4, 4],
};

export function creativeSupports(kind: CreativeKind, n: number, slides = 1) {
  const [a, b] = CREATIVE_RANGE[kind];
  if (slides > 1 && n > slides) {
    // En un carrusel se repite en cada diapositiva con las fotos que le tocan.
    return Math.floor(n / slides) >= a && Math.ceil(n / slides) <= b;
  }
  return n >= a && n <= b;
}

/** Fotos que van en cada diapositiva (repartidas lo más igual posible). */
function perSlide(n: number, slides: number) {
  return Array.from({ length: slides }, (_, i) => Math.floor(n / slides) + (i < n % slides ? 1 : 0));
}

// ---------------------------------------------------------------------------
// Utilidades geométricas
// ---------------------------------------------------------------------------

/** Recorta un polígono convexo por el semiplano a·x + b·y + c ≥ 0 (Sutherland–Hodgman). */
function clipHalf(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  const f = (p: Pt) => a * p[0] + b * p[1] + c;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

function rectPoly(r: Rect): Pt[] {
  return [
    [r.x, r.y],
    [r.x + r.w, r.y],
    [r.x + r.w, r.y + r.h],
    [r.x, r.y + r.h],
  ];
}

export function polyBBox(poly: Pt[]): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of poly) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

function polyArea(p: Pt[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Asigna huecos: el primer archivo va a la celda más grande, y así sucesivamente. */
function toCells(polys: Pt[][]): CellGeom[] {
  return polys
    .filter((p) => p.length >= 3)
    .map((poly) => ({ poly, area: polyArea(poly) }))
    .sort((a, b) => b.area - a.area)
    .map(({ poly }, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

// ---------------------------------------------------------------------------
// Diseños creativos
// ---------------------------------------------------------------------------

export function creativeCells(c: CreativeLayout, n: number, r: Rect, gap: number, slides = 1): CellGeom[] {
  if (slides > 1 && n > slides) {
    // Carrusel: el diseño se hace en cada diapositiva (así las fotos no quedan diminutas).
    const out: CellGeom[] = [];
    const sw = r.w / slides;
    let slot = 0;
    perSlide(n, slides).forEach((k, i) => {
      const rect: Rect = { x: r.x + i * sw + (i ? gap / 2 : 0), y: r.y, w: sw - (i ? gap / 2 : 0) - (i < slides - 1 ? gap / 2 : 0), h: r.h };
      const [a] = CREATIVE_RANGE[c.kind];
      const cells: CellGeom[] = k < a ? (k === 1 ? [{ slot: 0, ...rect }] : creativeOne({ ...c, kind: 'diagonal' }, k, rect, gap)) : creativeOne({ ...c, seed: c.seed + i }, k, rect, gap);
      cells.forEach((g) => out.push({ ...g, slot: slot + g.slot }));
      slot += k;
    });
    return out;
  }
  return creativeOne(c, n, r, gap);
}

function creativeOne(c: CreativeLayout, n: number, r: Rect, gap: number): CellGeom[] {
  const d = gap / 2;
  switch (c.kind) {
    case 'diagonal':
      return diagonal(n, r, d, c.seed);
    case 'waves':
      return waves(n, r, d, c.seed);
    case 'glass':
      return glass(n, r, d, c.seed);
    case 'fan':
      return fan(n, r, d, c.seed);
    case 'zigzag':
      return waves(n, r, d, c.seed, true);
    case 'rainbow':
      return rainbow(n, r, d, c.seed);
    case 'spiral':
      return spiral(n, r, d, c.seed);
    case 'diamond':
      return diamond(r, d, c.seed);
    case 'cross':
      return cross(r, d, c.seed);
    case 'mosaic':
      return mosaic(n, r, d, c.seed);
    case 'tilted':
      return tilted(n, r, d, c.seed);
    case 'chevron':
      return waves(n, r, d, c.seed, false, true);
    case 'triangles':
      return triangles(n, r, d, c.seed);
    case 'rays':
      return rays(n, r, d, c.seed);
    case 'diagonalV':
      return flipped(r, (q) => diagonal(n, q, d, c.seed));
    case 'wavesV':
      return flipped(r, (q) => waves(n, q, d, c.seed));
  }
}

/** Cuña entre dos ángulos desde P, recortada al rectángulo y con media separación a cada lado. */
function wedge(r: Rect, P: Pt, a1: number, a2: number, d: number, first: boolean, last: boolean): Pt[] {
  const u1: Pt = [Math.cos(a1), Math.sin(a1)];
  const u2: Pt = [Math.cos(a2), Math.sin(a2)];
  let p = rectPoly(r);
  p = clipHalf(p, -u1[1], u1[0], u1[1] * P[0] - u1[0] * P[1] - (first ? 0 : d));
  p = clipHalf(p, u2[1], -u2[0], -(u2[1] * P[0] - u2[0] * P[1]) - (last ? 0 : d));
  return p;
}

/** Abanico: cuñas que salen de un punto del borde (abajo, arriba o un lado). */
function fan(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const side = seed % 3; // 0 abajo, 1 arriba, 2 izquierda
  const P: Pt =
    side === 0 ? [r.x + r.w / 2, r.y + r.h] : side === 1 ? [r.x + r.w / 2, r.y] : [r.x, r.y + r.h / 2];
  const from = side === 0 ? Math.PI : side === 1 ? 0 : -Math.PI / 2;
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const a1 = from + (i * Math.PI) / n;
    const a2 = from + ((i + 1) * Math.PI) / n;
    polys.push(wedge(r, P, a1, a2, d, i === 0, i === n - 1));
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

/** Distancia desde P hasta el borde del rectángulo en la dirección del ángulo. */
function rayToRect(r: Rect, P: Pt, a: number): number {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let t = Infinity;
  if (dx > 1e-9) t = Math.min(t, (r.x + r.w - P[0]) / dx);
  if (dx < -1e-9) t = Math.min(t, (r.x - P[0]) / dx);
  if (dy > 1e-9) t = Math.min(t, (r.y + r.h - P[1]) / dy);
  if (dy < -1e-9) t = Math.min(t, (r.y - P[1]) / dy);
  return Math.max(0, t);
}

/** Arcoíris: bandas en arco alrededor de un punto del borde de abajo (o de arriba). */
function rainbow(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const up = seed % 2 === 0;
  const P: Pt = [r.x + r.w / 2, up ? r.y + r.h : r.y];
  const from = up ? Math.PI : 0;
  // Ángulos de muestra, con las esquinas incluidas para no recortarlas.
  const angles: number[] = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) angles.push(from + (i / steps) * Math.PI);
  for (const c of rectPoly(r)) {
    const a = Math.atan2(c[1] - P[1], c[0] - P[0]);
    const norm = up ? (a < 0 ? a + 2 * Math.PI : a) : a;
    if (norm > from && norm < from + Math.PI) angles.push(norm);
  }
  angles.sort((a, b) => a - b);
  // Radios: bandas del mismo grosor a lo alto; la de fuera llega hasta las esquinas.
  const radii = Array.from({ length: n + 1 }, (_, i) => (i === n ? Infinity : (r.h * i) / n));
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const r0 = i === 0 ? 0 : radii[i] + d;
    const outer: Pt[] = [];
    const inner: Pt[] = [];
    for (const a of angles) {
      const lim = rayToRect(r, P, a);
      const ro = Math.min(lim, i === n - 1 ? Infinity : radii[i + 1] - d);
      const ri = Math.min(r0, lim);
      outer.push([P[0] + Math.cos(a) * ro, P[1] + Math.sin(a) * ro]);
      inner.push([P[0] + Math.cos(a) * ri, P[1] + Math.sin(a) * ri]);
    }
    polys.push([...outer, ...inner.reverse()]);
  }
  // De dentro afuera: la del centro es la primera foto.
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

/** Espiral áurea: cada foto ocupa una parte del espacio que queda, girando. */
function spiral(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const cw = seed % 2 === 0; // sentido de giro
  let rest: Rect = { ...r };
  const out: Rect[] = [];
  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      out.push(rest);
      break;
    }
    // Parte del espacio que queda: equilibrada para que las últimas no sean diminutas.
    const ratio = Math.min(0.62, 1.3 / (n - i));
    // Lado que se corta: arriba, derecha, abajo, izquierda (o al revés).
    const dirs = cw ? ['top', 'right', 'bottom', 'left'] : ['top', 'left', 'bottom', 'right'];
    const side = dirs[i % 4];
    if (side === 'top' || side === 'bottom') {
      const h = rest.h * ratio;
      if (side === 'top') {
        out.push({ x: rest.x, y: rest.y, w: rest.w, h: h - d });
        rest = { x: rest.x, y: rest.y + h + d, w: rest.w, h: rest.h - h - d };
      } else {
        out.push({ x: rest.x, y: rest.y + rest.h - h + d, w: rest.w, h: h - d });
        rest = { x: rest.x, y: rest.y, w: rest.w, h: rest.h - h - d };
      }
    } else {
      const w = rest.w * ratio;
      if (side === 'left') {
        out.push({ x: rest.x, y: rest.y, w: w - d, h: rest.h });
        rest = { x: rest.x + w + d, y: rest.y, w: rest.w - w - d, h: rest.h };
      } else {
        out.push({ x: rest.x + rest.w - w + d, y: rest.y, w: w - d, h: rest.h });
        rest = { x: rest.x, y: rest.y, w: rest.w - w - d, h: rest.h };
      }
    }
  }
  return out.map((q, slot) => ({ slot, poly: rectPoly(q), ...polyBBox(rectPoly(q)) }));
}

/** Diamante: un rombo en el centro, con sus puntas en los bordes, y cuatro esquinas. */
function diamond(r: Rect, d: number, seed: number): CellGeom[] {
  const rand = rng(seed + 11);
  const cx = r.x + r.w * (0.42 + 0.16 * rand());
  const cy = r.y + r.h * (0.42 + 0.16 * rand());
  const top: Pt = [cx, r.y];
  const right: Pt = [r.x + r.w, cy];
  const bottom: Pt = [cx, r.y + r.h];
  const left: Pt = [r.x, cy];
  const edges: [Pt, Pt][] = [
    [left, top],
    [top, right],
    [right, bottom],
    [bottom, left],
  ];
  let center = rectPoly(r);
  const corners: Pt[][] = [];
  for (const [a, b] of edges) {
    // Normal hacia fuera del rombo (en pantalla, con y hacia abajo, el rombo va en sentido horario).
    const nx = b[1] - a[1];
    const ny = -(b[0] - a[0]);
    const len = Math.hypot(nx, ny) || 1;
    const c0 = -(nx * a[0] + ny * a[1]) / len;
    corners.push(clipHalf(rectPoly(r), nx / len, ny / len, c0 - d));
    center = clipHalf(center, -nx / len, -ny / len, -c0 - d);
  }
  return toCells([center, ...corners]);
}

/** Aspa: dos diagonales que dividen en cuatro triángulos. */
function cross(r: Rect, d: number, seed: number): CellGeom[] {
  const rand = rng(seed + 3);
  const P: Pt = [r.x + r.w * (0.4 + 0.2 * rand()), r.y + r.h * (0.4 + 0.2 * rand())];
  const cs = rectPoly(r);
  const ang = cs.map((c) => Math.atan2(c[1] - P[1], c[0] - P[0]));
  const polys: Pt[][] = [];
  for (let i = 0; i < 4; i++) {
    let a1 = ang[i];
    let a2 = ang[(i + 1) % 4];
    if (a2 < a1) a2 += 2 * Math.PI;
    polys.push(wedge(r, P, a1, a2, d, false, false));
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

function diagonal(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const dir = seed % 2 === 0 ? 1 : -1;
  const tilt = r.h * (0.16 + 0.08 * ((seed >> 1) % 3)) * dir;
  const m = -tilt / r.w; // pendiente (y crece hacia abajo)
  const k = Math.sqrt(1 + m * m) * d;
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    let p = rectPoly(r);
    if (i > 0) {
      const yk = r.y + (r.h * i) / n;
      const q = yk + tilt / 2 - m * r.x; // y = m·x + q
      p = clipHalf(p, -m, 1, -(q + k)); // por debajo de la línea i
    }
    if (i < n - 1) {
      const yk = r.y + (r.h * (i + 1)) / n;
      const q = yk + tilt / 2 - m * r.x;
      p = clipHalf(p, m, -1, q - k); // por encima de la línea i+1
    }
    polys.push(p);
  }
  // Aquí el orden natural (de arriba abajo) es más intuitivo que por tamaño.
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

function waves(n: number, r: Rect, d: number, seed: number, zig = false, chevron = false): CellGeom[] {
  const A = chevron ? Math.min((r.h / n) * 0.55, 260) : Math.min((r.h / n) * 0.2, 70);
  const lambda = r.w * (0.75 + 0.15 * (seed % 3));
  const steps = zig || chevron ? 120 : 48;
  // Ondas suaves o en zigzag (onda triangular).
  const tri = (t: number) => (2 / Math.PI) * Math.asin(Math.sin(t));
  const vee = (x: number) => (seed % 2 ? 1 : -1) * (Math.abs((2 * (x - r.x)) / r.w - 1) - 0.5) * 2;
  const boundary = (k: number, x: number) =>
    chevron ? r.y + (r.h * k) / n + A * vee(x) : r.y + (r.h * k) / n + A * (zig ? tri : Math.sin)((2 * Math.PI * (x - r.x)) / (zig ? lambda * 0.45 : lambda) + seed * 1.3 + k * (zig ? 0 : 1.7));
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const top: Pt[] = [];
    const bottom: Pt[] = [];
    for (let s = 0; s <= steps; s++) {
      const x = r.x + (r.w * s) / steps;
      top.push([x, i === 0 ? r.y : boundary(i, x) + d]);
      bottom.push([x, i === n - 1 ? r.y + r.h : boundary(i + 1, x) - d]);
    }
    polys.push([...top, ...bottom.reverse()]);
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

function glass(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const rand = rng(seed + 7);
  const P: Pt = [r.x + r.w * (0.32 + 0.36 * rand()), r.y + r.h * (0.3 + 0.35 * rand())];
  const step = (2 * Math.PI) / n;
  const start = rand() * 2 * Math.PI;
  const angles: number[] = [];
  for (let i = 0; i < n; i++) angles.push(start + i * step + (rand() - 0.5) * step * 0.55);
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const a1 = angles[i];
    const a2 = angles[(i + 1) % n] + (i === n - 1 ? 2 * Math.PI : 0);
    const u1: Pt = [Math.cos(a1), Math.sin(a1)];
    const u2: Pt = [Math.cos(a2), Math.sin(a2)];
    let p = rectPoly(r);
    // A la izquierda del rayo 1: cross(u1, p - P) ≥ d
    p = clipHalf(p, -u1[1], u1[0], u1[1] * P[0] - u1[0] * P[1] - d);
    // A la derecha del rayo 2: cross(u2, p - P) ≤ -d
    p = clipHalf(p, u2[1], -u2[0], -(u2[1] * P[0] - u2[0] * P[1]) - d);
    polys.push(p);
  }
  return toCells(polys);
}


// ---- Más diseños creativos (valen para muchas fotos) ----

function centroid(p: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    const f = x1 * y2 - x2 * y1;
    a += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a) < 1e-9) return p[0];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Mosaico: teselas irregulares (diagrama de Voronoi relajado para que sean parecidas). */
function mosaic(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const rand = rng(seed + 19);
  let pts: Pt[] = Array.from({ length: n }, () => [r.x + r.w * (0.08 + 0.84 * rand()), r.y + r.h * (0.08 + 0.84 * rand())]);
  const cells = (gap: number) =>
    pts.map((pi, i) => {
      let poly = rectPoly(r);
      pts.forEach((pj, j) => {
        if (i === j) return;
        const vx = pj[0] - pi[0];
        const vy = pj[1] - pi[1];
        const len = Math.hypot(vx, vy) || 1;
        const c = (pj[0] * pj[0] + pj[1] * pj[1] - pi[0] * pi[0] - pi[1] * pi[1]) / 2;
        poly = clipHalf(poly, -vx, -vy, c - gap * len);
      });
      return poly;
    });
  for (let it = 0; it < 6; it++) pts = cells(0).map((p, i) => (p.length >= 3 ? centroid(p) : pts[i]));
  return toCells(cells(d));
}

/** Filas inclinadas: cada fila partida en dos por una línea en diagonal (en zigzag). */
function tilted(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const rows = Math.ceil(n / 2);
  const t = r.h / rows;
  const slope = (seed % 2 ? 1 : -1) * Math.min(0.28, (t * 0.5) / r.w);
  const polys: Pt[][] = [];
  let left = n;
  for (let k = 0; k < rows; k++) {
    let p = rectPoly(r);
    // Bordes de la fila: líneas inclinadas que pasan por el centro (y alternan el sentido).
    const sl = (j: number) => (j % 2 ? -slope : slope);
    const mid = r.x + r.w / 2;
    if (k > 0) {
      const s0 = sl(k);
      const y0 = r.y + t * k;
      p = clipHalf(p, -s0, 1, -(y0 - s0 * mid) - d);
    }
    if (k < rows - 1) {
      const s1 = sl(k + 1);
      const y1 = r.y + t * (k + 1);
      p = clipHalf(p, s1, -1, y1 - s1 * mid - d);
    }
    const two = left > rows - k;
    left -= two ? 2 : 1;
    if (!two) {
      polys.push(p);
      continue;
    }
    // Corte casi vertical, inclinado, cerca del centro.
    const cx = r.x + r.w * (0.42 + 0.16 * ((k + seed) % 3) / 2);
    const lean = (k % 2 ? 1 : -1) * t * 0.22;
    const ax = cx - lean / 2;
    const bx = cx + lean / 2;
    const ay = r.y + t * k;
    const by = r.y + t * (k + 1);
    const nx = by - ay;
    const ny = -(bx - ax);
    const len = Math.hypot(nx, ny);
    const c0 = -(nx * ax + ny * ay) / len;
    polys.push(clipHalf(p, -nx / len, -ny / len, -c0 - d));
    polys.push(clipHalf(p, nx / len, ny / len, c0 - d));
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

/** Triángulos: filas de rectángulos partidos en diagonal, alternando el sentido. */
function triangles(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const rows = Math.ceil(n / 2);
  const t = r.h / rows;
  const polys: Pt[][] = [];
  let left = n;
  for (let k = 0; k < rows; k++) {
    const row: Rect = { x: r.x, y: r.y + t * k + (k ? d : 0), w: r.w, h: t - (k ? d : 0) - (k < rows - 1 ? d : 0) };
    const two = left > rows - k;
    left -= two ? 2 : 1;
    if (!two) {
      polys.push(rectPoly(row));
      continue;
    }
    const down = (k + seed) % 2 === 0;
    const a: Pt = down ? [row.x, row.y] : [row.x, row.y + row.h];
    const b: Pt = down ? [row.x + row.w, row.y + row.h] : [row.x + row.w, row.y];
    const nx = b[1] - a[1];
    const ny = -(b[0] - a[0]);
    const len = Math.hypot(nx, ny);
    const c0 = -(nx * a[0] + ny * a[1]) / len;
    polys.push(clipHalf(rectPoly(row), nx / len, ny / len, c0 - d));
    polys.push(clipHalf(rectPoly(row), -nx / len, -ny / len, -c0 - d));
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

/** Rayos: porciones iguales alrededor del centro, como un sol. */
function rays(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const P: Pt = [r.x + r.w / 2, r.y + r.h / 2];
  const start = -Math.PI / 2 + (seed % 4) * (Math.PI / (2 * n));
  const polys: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const a1 = start + (i * 2 * Math.PI) / n;
    const a2 = start + ((i + 1) * 2 * Math.PI) / n;
    const u1: Pt = [Math.cos(a1), Math.sin(a1)];
    const u2: Pt = [Math.cos(a2), Math.sin(a2)];
    let p = rectPoly(r);
    p = clipHalf(p, -u1[1], u1[0], u1[1] * P[0] - u1[0] * P[1] - d);
    p = clipHalf(p, u2[1], -u2[0], -(u2[1] * P[0] - u2[0] * P[1]) - d);
    polys.push(p);
  }
  return polys.map((poly, slot) => ({ slot, poly, ...polyBBox(poly) }));
}

/** El mismo diseño girado: se calcula con x e y intercambiadas. */
function flipped(r: Rect, make: (q: Rect) => CellGeom[]): CellGeom[] {
  const q: Rect = { x: r.y, y: r.x, w: r.h, h: r.w };
  return make(q).map((c) => {
    const poly = (c.poly ?? rectPoly(c)).map(([x, y]) => [y, x] as Pt);
    return { slot: c.slot, poly, ...polyBBox(poly) };
  });
}

// ---------------------------------------------------------------------------
// Máscaras por celda
// ---------------------------------------------------------------------------

const RAW: Record<Exclude<CellShape, 'rect' | 'arch'>, Pt[]> = {
  circle: Array.from({ length: 72 }, (_, i) => {
    const t = (i / 72) * 2 * Math.PI;
    return [Math.cos(t), Math.sin(t)] as Pt;
  }),
  heart: Array.from({ length: 96 }, (_, i) => {
    const t = (i / 96) * 2 * Math.PI;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return [x, y] as Pt;
  }),
  star: Array.from({ length: 10 }, (_, i) => {
    const t = (i / 10) * 2 * Math.PI - Math.PI / 2;
    const rr = i % 2 === 0 ? 1 : 0.46;
    return [Math.cos(t) * rr, Math.sin(t) * rr] as Pt;
  }),
  hexagon: Array.from({ length: 6 }, (_, i) => {
    const t = (i / 6) * 2 * Math.PI - Math.PI / 2;
    return [Math.cos(t), Math.sin(t)] as Pt;
  }),
};

function fit(raw: Pt[], r: Rect, margin = 0.94): Pt[] {
  const b = polyBBox(raw);
  const s = Math.min(r.w / b.w, r.h / b.h) * margin;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return raw.map(([x, y]) => [cx + (x - b.x - b.w / 2) * s, cy + (y - b.y - b.h / 2) * s] as Pt);
}

export function maskPoly(shape: CellShape, r: Rect): Pt[] | undefined {
  if (shape === 'rect') return undefined;
  if (shape === 'arch') {
    // Rectángulo con la parte de arriba en semicírculo (ocupa toda la celda).
    const rad = Math.min(r.w / 2, r.h / 2);
    const pts: Pt[] = [];
    for (let i = 0; i <= 36; i++) {
      const t = Math.PI + (i / 36) * Math.PI;
      pts.push([r.x + r.w / 2 + Math.cos(t) * (r.w / 2), r.y + rad + Math.sin(t) * rad]);
    }
    pts.push([r.x + r.w, r.y + r.h], [r.x, r.y + r.h]);
    return pts;
  }
  return fit(RAW[shape], r);
}

export const SHAPES: { id: CellShape; label: string }[] = [
  { id: 'rect', get label() { return tr('SHAPES.STRAIGHT'); } },
  { id: 'circle', get label() { return tr('COMMON.CIRCLE'); } },
  { id: 'heart', get label() { return tr('COMMON.HEART'); } },
  { id: 'star', get label() { return tr('COMMON.STAR'); } },
  { id: 'hexagon', get label() { return tr('SHAPES.HEXAGON'); } },
  { id: 'arch', get label() { return tr('SHAPES.ARCH'); } },
];

export const CREATIVE: { kind: CreativeKind; label: string }[] = [
  { kind: 'glass', get label() { return tr('SHAPES.BROKEN_GLASS'); } },
  { kind: 'diagonal', label: 'Diagonal' },
  { kind: 'waves', get label() { return tr('SHAPES.WAVES'); } },
  { kind: 'zigzag', label: 'Zigzag' },
  { kind: 'fan', get label() { return tr('SHAPES.FAN'); } },
  { kind: 'rainbow', get label() { return tr('COMMON.RAINBOW'); } },
  { kind: 'spiral', get label() { return tr('SHAPES.SPIRAL'); } },
  { kind: 'diamond', get label() { return tr('COMMON.DIAMOND'); } },
  { kind: 'cross', get label() { return tr('SHAPES.CROSS'); } },
  { kind: 'mosaic', get label() { return tr('SHAPES.MOSAIC'); } },
  { kind: 'tilted', get label() { return tr('SHAPES.TILTED'); } },
  { kind: 'chevron', get label() { return tr('SHAPES.CHEVRONS'); } },
  { kind: 'triangles', get label() { return tr('SHAPES.TRIANGLES'); } },
  { kind: 'rays', get label() { return tr('SHAPES.RAYS'); } },
  { kind: 'diagonalV', get label() { return tr('SHAPES.VERTICAL_DIAGONAL'); } },
  { kind: 'wavesV', get label() { return tr('SHAPES.VERTICAL_WAVES'); } },
];

export function polyToSvg(poly: Pt[], ox = 0, oy = 0, k = 1): string {
  return poly.map(([x, y]) => `${((x - ox) * k).toFixed(1)},${((y - oy) * k).toFixed(1)}`).join(' ');
}
