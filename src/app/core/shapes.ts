/**
 * Formas creativas:
 *  - Máscaras por celda (círculo, corazón, estrella, hexágono, arco) sobre cualquier diseño.
 *  - Diseños especiales con celdas no rectangulares: diagonal, ondas y cristal roto.
 * Todo se describe como polígonos en la base 1080×1920.
 */
import { Rect } from './layout';

export type Pt = [number, number];
export type CellShape = 'rect' | 'circle' | 'heart' | 'star' | 'hexagon' | 'arch';
export type CreativeKind = 'diagonal' | 'waves' | 'glass';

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
  diagonal: [2, 6],
  waves: [2, 6],
  glass: [3, 10],
};

export function creativeSupports(kind: CreativeKind, n: number) {
  const [a, b] = CREATIVE_RANGE[kind];
  return n >= a && n <= b;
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

export function creativeCells(c: CreativeLayout, n: number, r: Rect, gap: number): CellGeom[] {
  const d = gap / 2;
  switch (c.kind) {
    case 'diagonal':
      return diagonal(n, r, d, c.seed);
    case 'waves':
      return waves(n, r, d, c.seed);
    case 'glass':
      return glass(n, r, d, c.seed);
  }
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

function waves(n: number, r: Rect, d: number, seed: number): CellGeom[] {
  const A = Math.min((r.h / n) * 0.2, 70);
  const lambda = r.w * (0.75 + 0.15 * (seed % 3));
  const steps = 48;
  const boundary = (k: number, x: number) =>
    r.y + (r.h * k) / n + A * Math.sin((2 * Math.PI * (x - r.x)) / lambda + seed * 1.3 + k * 1.7);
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
  { id: 'rect', label: 'Recto' },
  { id: 'circle', label: 'Círculo' },
  { id: 'heart', label: 'Corazón' },
  { id: 'star', label: 'Estrella' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'arch', label: 'Arco' },
];

export const CREATIVE: { kind: CreativeKind; label: string }[] = [
  { kind: 'glass', label: 'Cristal roto' },
  { kind: 'diagonal', label: 'Diagonal' },
  { kind: 'waves', label: 'Ondas' },
];

export function polyToSvg(poly: Pt[], ox = 0, oy = 0, k = 1): string {
  return poly.map(([x, y]) => `${((x - ox) * k).toFixed(1)},${((y - oy) * k).toFixed(1)}`).join(' ');
}
