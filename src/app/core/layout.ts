/**
 * Diseños tipo "guillotina": un árbol de divisiones horizontales/verticales.
 *  - 'h': hijos lado a lado (columnas)
 *  - 'v': hijos apilados (filas)
 */
export type Dir = 'h' | 'v';

export interface LeafNode {
  kind: 'leaf';
  slot: number;
}

export interface SplitNode {
  kind: 'split';
  dir: Dir;
  /** Proporciones de cada hijo; suman 1. */
  sizes: number[];
  children: LayoutNode[];
}

export type LayoutNode = LeafNode | SplitNode;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CellRect extends Rect {
  slot: number;
}

export interface DividerInfo {
  node: SplitNode;
  /** Separador entre el hijo `index` y el `index + 1`. */
  index: number;
  dir: Dir;
  /** Posición del centro del separador. */
  x: number;
  y: number;
  /** Longitud del separador (en el eje transversal). */
  length: number;
  /** Espacio disponible para repartir entre hijos (sin huecos). */
  avail: number;
}

export interface LayoutResult {
  cells: CellRect[];
  dividers: DividerInfo[];
}

export const MIN_SIZE = 0.06;

export function computeLayout(node: LayoutNode, rect: Rect, gap: number): LayoutResult {
  const out: LayoutResult = { cells: [], dividers: [] };
  walk(node, rect, gap, out);
  return out;
}

function walk(node: LayoutNode, r: Rect, gap: number, out: LayoutResult): void {
  if (node.kind === 'leaf') {
    out.cells.push({ slot: node.slot, ...r });
    return;
  }
  const n = node.children.length;
  const horizontal = node.dir === 'h';
  const total = horizontal ? r.w : r.h;
  const avail = Math.max(0, total - gap * (n - 1));
  let pos = horizontal ? r.x : r.y;
  for (let i = 0; i < n; i++) {
    const size = avail * node.sizes[i];
    const child: Rect = horizontal
      ? { x: pos, y: r.y, w: size, h: r.h }
      : { x: r.x, y: pos, w: r.w, h: size };
    walk(node.children[i], child, gap, out);
    pos += size;
    if (i < n - 1) {
      const center = pos + gap / 2;
      out.dividers.push({
        node,
        index: i,
        dir: node.dir,
        x: horizontal ? center : r.x + r.w / 2,
        y: horizontal ? r.y + r.h / 2 : center,
        length: horizontal ? r.h : r.w,
        avail,
      });
      pos += gap;
    }
  }
}

// ---------------------------------------------------------------------------
// Construcción de presets
// ---------------------------------------------------------------------------

export function leaf(slot: number): LeafNode {
  return { kind: 'leaf', slot };
}

export function split(dir: Dir, children: LayoutNode[], weights?: number[]): SplitNode {
  const w = weights ?? children.map(() => 1);
  const sum = w.reduce((a, b) => a + b, 0);
  return { kind: 'split', dir, children, sizes: w.map((v) => v / sum) };
}

/** Grupos a lo largo de `dir`; cada grupo reparte sus celdas en la dirección contraria. */
export function grid(counts: number[], dir: Dir = 'v', weights?: number[]): LayoutNode {
  let slot = 0;
  const cross: Dir = dir === 'v' ? 'h' : 'v';
  const groups = counts.map((c) => {
    if (c === 1) return leaf(slot++);
    const leaves: LayoutNode[] = [];
    for (let i = 0; i < c; i++) leaves.push(leaf(slot++));
    return split(cross, leaves);
  });
  if (groups.length === 1) return groups[0];
  return split(dir, groups, weights);
}

export function transpose(node: LayoutNode): LayoutNode {
  if (node.kind === 'leaf') return { ...node };
  return {
    kind: 'split',
    dir: node.dir === 'h' ? 'v' : 'h',
    sizes: [...node.sizes],
    children: node.children.map(transpose),
  };
}

export function cloneLayout(node: LayoutNode): LayoutNode {
  return JSON.parse(JSON.stringify(node));
}

export function signature(node: LayoutNode): string {
  if (node.kind === 'leaf') return 'L';
  return `${node.dir}(${node.sizes.map((s) => s.toFixed(2)).join(',')}|${node.children.map(signature).join(',')})`;
}

export function equalize(node: LayoutNode): void {
  if (node.kind === 'leaf') return;
  node.sizes = node.children.map(() => 1 / node.children.length);
  node.children.forEach(equalize);
}

function compositions(n: number, maxParts: number, maxPart: number): number[][] {
  const res: number[][] = [];
  const rec = (left: number, acc: number[]) => {
    if (left === 0) {
      res.push([...acc]);
      return;
    }
    if (acc.length >= maxParts) return;
    for (let p = 1; p <= Math.min(maxPart, left); p++) {
      acc.push(p);
      rec(left - p, acc);
      acc.pop();
    }
  };
  rec(n, []);
  return res;
}

function isHero(c: number[]): boolean {
  if (c.length < 2) return false;
  const ones = c.filter((v) => v === 1).length;
  if (ones !== 1) return false;
  if (c[0] !== 1 && c[c.length - 1] !== 1) return false;
  const rest = c.filter((v) => v !== 1);
  return rest.every((v) => v === rest[0]) && rest[0] >= 2;
}

function heroWeights(c: number[]): number[] {
  return c.map((v) => (v === 1 ? 1.6 : 1));
}

export interface Preset {
  id: string;
  node: LayoutNode;
}

/** Genera los diseños predefinidos para `n` elementos (1..10). */
export function presetsFor(n: number): Preset[] {
  if (n <= 1) return [{ id: 'L', node: leaf(0) }];

  const comps = compositions(n, 5, 4).filter((c) => {
    const max = Math.max(...c);
    const min = Math.min(...c);
    if (c.length === 1) return n <= 4; // todas en columnas
    if (c.every((v) => v === 1)) return n <= 6; // todas en filas
    return max - min <= 1 || isHero(c);
  });

  const target = Math.ceil(n / 2);
  const score = (c: number[]) => {
    if (isHero(c)) return 0.2 + Math.abs(c.length - target) * 0.3;
    return Math.max(...c) - Math.min(...c) + Math.abs(c.length - target) * 0.4;
  };
  comps.sort((a, b) => score(a) - score(b));

  const seen = new Set<string>();
  const list: Preset[] = [];
  const add = (node: LayoutNode) => {
    const sig = signature(node);
    if (seen.has(sig)) return;
    seen.add(sig);
    list.push({ id: sig, node });
  };

  const rows = comps.map((c) => grid(c, 'v', isHero(c) ? heroWeights(c) : undefined));
  rows.forEach(add);
  rows.forEach((r) => add(transpose(r)));

  return list.slice(0, 24);
}

/**
 * Diseños para un carrusel de `slides` diapositivas: reparte las fotos en columnas que
 * coinciden con cada diapositiva, y una variante con una foto panorámica que cruza todas.
 */
export function slidePresets(n: number, slides: number): Preset[] {
  if (slides <= 1 || n < 1) return [];
  const out: Preset[] = [];
  if (n >= slides) {
    const counts = Array.from({ length: slides }, (_, i) => Math.floor(n / slides) + (i < n % slides ? 1 : 0));
    // Columnas: una por diapositiva, cada una con sus fotos apiladas.
    const cols = grid(counts, 'h');
    out.push({ id: `S${slides}:${signature(cols)}`, node: cols });
    // Fotos en fila dentro de cada diapositiva.
    let slot = 0;
    const side = split(
      'h',
      counts.map((c) => (c === 1 ? leaf(slot++) : split('h', Array.from({ length: c }, () => leaf(slot++))))),
    );
    out.push({ id: `S${slides}r:${signature(side)}`, node: side });
  }
  if (n >= 2) {
    // Una foto panorámica arriba que cruza todas las diapositivas, y el resto debajo.
    const rest = n - 1;
    const below = rest === 1 ? leaf(1) : split('h', Array.from({ length: rest }, (_, i) => leaf(i + 1)));
    const pano = split('v', [leaf(0), below], [0.6, 0.4]);
    out.push({ id: `S${slides}p:${signature(pano)}`, node: pano });
  }
  return out;
}
