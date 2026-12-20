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

  const comps = (n > 10 ? compositions(n, 6, 5) : compositions(n, 5, 4)).filter((c) => {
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
  // Dos árboles distintos pueden verse igual (p. ej. 2×2 en filas o en columnas): se
  // comparan por cómo quedan las celdas, no por cómo está montado el árbol.
  const add = (node: LayoutNode) => {
    const sig = signature(node);
    const look = visualKey(node);
    if (seen.has(sig) || seen.has(look)) return;
    seen.add(sig);
    seen.add(look);
    list.push({ id: sig, node });
  };

  const rows = comps.map((c) => grid(c, 'v', isHero(c) ? heroWeights(c) : undefined));
  rows.forEach(add);
  rows.forEach((r) => add(transpose(r)));

  // Viñetas: rejillas con celdas de distintos tamaños, alternando grande y pequeña por fila
  // (tipo cómic), y su versión en columnas.
  const comics = comps
    .filter((c) => c.length >= 2 && c.length <= 4 && c.every((v) => v >= 2 && v <= 3))
    .slice(0, 3)
    .map((c) => {
      let slot = 0;
      const rowsN = c.map((cnt, k) =>
        split(
          'h',
          Array.from({ length: cnt }, () => leaf(slot++)),
          Array.from({ length: cnt }, (_, i) => ((i + k) % 2 ? 1 : 1.7)),
        ),
      );
      return split('v', rowsN, c.map((_, k) => (k % 2 ? 1 : 1.25)));
    });
  comics.forEach(add);
  comics.forEach((r) => add(transpose(r)));

  return list.slice(0, 30);
}

/**
 * Diseños para un carrusel de `slides` diapositivas. Se piensan por diapositiva (cada una
 * con su propio reparto) y con piezas que cruzan el corte: una foto que ocupa una
 * diapositiva y media o dos, o una panorámica arriba que recorre varias.
 */
export function slidePresets(n: number, slides: number): Preset[] {
  if (slides <= 1 || n < 1) return [];
  const S = slides;
  const out: Preset[] = [];
  const seen = new Set<string>();
  let slot = 0;

  /** Un tramo de `k` fotos (para un ancho de `wu` diapositivas), con variantes. */
  const block = (k: number, wu: number, variant: number): LayoutNode => {
    const L = () => leaf(slot++);
    if (k === 1) return L();
    const tall = wu <= 1.01; // un tramo de una diapositiva vertical: mejor apilar
    if (k === 2) return tall ? split('v', [L(), L()], variant % 2 ? [1.5, 1] : [1, 1]) : split('h', [L(), L()], variant % 2 ? [1.4, 1] : [1, 1]);
    if (k === 3) {
      if (variant % 3 === 0) return split('v', [L(), split('h', [L(), L()])], [1.3, 1]);
      if (variant % 3 === 1) return split('v', [split('h', [L(), L()]), L()], [1, 1.3]);
      return tall ? split('v', [L(), L(), L()]) : split('h', [L(), split('v', [L(), L()])], [1.3, 1]);
    }
    if (k === 4) return variant % 2 ? split('v', [L(), split('h', [L(), L(), L()])], [1.6, 1]) : split('v', [split('h', [L(), L()]), split('h', [L(), L()])]);
    if (k === 5) return split('v', [split('h', [L(), L()]), L(), split('h', [L(), L()])], [1, 1.2, 1]);
    // 6 o más: filas de dos (o de tres si el tramo es ancho).
    const per = wu >= 1.5 ? 3 : 2;
    const rows: LayoutNode[] = [];
    for (let left = k; left > 0; ) {
      const c = Math.min(per, left);
      rows.push(c === 1 ? L() : split('h', Array.from({ length: c }, L)));
      left -= c;
    }
    return split('v', rows);
  };

  const add = (make: () => LayoutNode) => {
    slot = 0;
    const node = make();
    if (slot !== n) return;
    const key = visualKey(node);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ id: `S${S}:${signature(node)}`, node });
  };

  /** Reparte `n` fotos en tramos de anchos `widths`; `fixed` fija cuántas van en algunos. */
  const spread = (widths: number[], fixed: (number | null)[] = []) => {
    const counts = widths.map((_, i) => fixed[i] ?? 0);
    let left = n - counts.reduce((a, b) => a + b, 0);
    const free = widths.map((_, i) => i).filter((i) => fixed[i] == null);
    if (left < free.length || !free.length) return null;
    free.forEach((i) => (counts[i] = 1));
    left -= free.length;
    // Lo que sobra, en los tramos libres por turnos (primero los más anchos).
    const order = [...free].sort((a, b) => widths[b] - widths[a]);
    for (let i = 0; left > 0; i++, left--) counts[order[i % order.length]]++;
    return counts;
  };
  const row = (widths: number[], counts: number[], variant = 0) => () =>
    widths.length === 1 ? block(counts[0], widths[0], variant) : split('h', widths.map((w, i) => block(counts[i], w, variant + i)), widths);

  const uni = Array.from({ length: S }, () => 1);
  const patterns: { w: number[]; fixed?: (number | null)[] }[] = [
    { w: uni },
    // Una foto grande que ocupa una diapositiva y media o dos.
    // (los tramos de media diapositiva completan la que se cruza, así el resto sigue alineado)
    ...(S >= 2 ? [{ w: [1.5, 0.5, ...Array(S - 2).fill(1)], fixed: [1] as (number | null)[] }] : []),
    ...(S >= 3 ? [{ w: [2, ...Array(S - 2).fill(1)], fixed: [1] as (number | null)[] }] : []),
    ...(S >= 3 ? [{ w: [...Array(S - 2).fill(1), 2], fixed: [...Array(S - 2).fill(null), 1] as (number | null)[] }] : []),
    ...(S >= 4 ? [{ w: [1, 2, ...Array(S - 3).fill(1)], fixed: [null, 1] as (number | null)[] }] : []),
    ...(S >= 3 ? [{ w: [1, 1.5, 0.5, ...Array(S - 3).fill(1)], fixed: [null, 1] as (number | null)[] }] : []),
    ...(S >= 4 ? [{ w: [1, 0.5, 1.5, ...Array(S - 3).fill(1)], fixed: [null, null, 1] as (number | null)[] }] : []),
    ...(S === 2 ? [{ w: [0.5, 1.5], fixed: [null, 1] as (number | null)[] }] : []),
  ];
  // Ritmo: una diapositiva con una sola foto y la siguiente con varias, alternando.
  const alternate = () => {
    const fixed = uni.map((_, i) => (i % 2 === 0 ? 1 : null));
    return spread(uni, fixed);
  };

  for (let v = 0; v < 3; v++) {
    for (const p of patterns) {
      const c = spread(p.w, p.fixed ?? []);
      if (c) add(row(p.w, c, v));
    }
    const alt = alternate();
    if (alt) add(row(uni, alt, v));
  }

  // Menos fotos que diapositivas: tramos que cruzan varias.
  if (n < S) {
    const w = Array.from({ length: n }, () => S / n);
    add(() => split('h', w.map(() => leaf(slot++)), w));
    if (n >= 2) {
      const w2 = [S - (n - 1), ...Array(n - 1).fill(1)];
      add(() => split('h', w2.map(() => leaf(slot++)), w2));
    }
  }

  // Panorámica arriba que recorre el carrusel y el resto, por diapositivas, debajo.
  if (n >= 2) {
    const rest = n - 1;
    for (const h of [0.55, 0.4]) {
      add(() => {
        const top = leaf(slot++);
        const c = rest >= S ? uni.map((_, i) => Math.floor(rest / S) + (i < rest % S ? 1 : 0)) : null;
        let below: LayoutNode;
        if (c && c.every((x) => x >= 1)) below = split('h', uni.map((_, i) => block(c[i], 1, i)), uni);
        else below = rest === 1 ? leaf(slot++) : split('h', Array.from({ length: rest }, () => leaf(slot++)));
        return split('v', [top, below], [h, 1 - h]);
      });
    }
  }
  return out;
}

/**
 * Una rejilla (filas con el mismo número de celdas alineadas, o columnas) se puede «girar»:
 * filas de columnas ⇄ columnas de filas, con el mismo aspecto. Así cada celda puede tener su
 * propia altura (o anchura) sin que el resto de la fila cambie.
 */
export function transposableCount(node: SplitNode): number {
  const kids = node.children;
  if (kids.length < 2) return 0;
  const cross = node.dir === 'h' ? 'v' : 'h';
  const first = kids[0];
  if (first.kind !== 'split' || first.dir !== cross) return 0;
  const n = first.children.length;
  for (const k of kids) {
    if (k.kind !== 'split' || k.dir !== cross || k.children.length !== n) return 0;
    for (let i = 0; i < n; i++) if (Math.abs(k.sizes[i] - first.sizes[i]) > 0.004) return 0;
  }
  return n;
}

/** Gira la rejilla sobre el mismo objeto (filas de columnas → columnas de filas). */
export function transposeGrid(node: SplitNode): void {
  const n = transposableCount(node);
  if (!n) return;
  const rows = node.children as SplitNode[];
  const rowSizes = [...node.sizes];
  const colSizes = [...rows[0].sizes];
  const dir = node.dir;
  node.dir = rows[0].dir;
  node.sizes = colSizes;
  node.children = Array.from({ length: n }, (_, j) => ({
    kind: 'split' as const,
    dir,
    sizes: [...rowSizes],
    children: rows.map((r) => r.children[j]),
  }));
}

export function parentOf(root: LayoutNode, target: LayoutNode): SplitNode | null {
  if (root.kind === 'leaf') return null;
  for (const c of root.children) {
    if (c === target) return root;
    const p = parentOf(c, target);
    if (p) return p;
  }
  return null;
}

/** Huella visual de un diseño: los rectángulos de las celdas (sin importar el orden). */
export function visualKey(node: LayoutNode): string {
  const cells = computeLayout(node, { x: 0, y: 0, w: 1, h: 1 }, 0).cells;
  return (
    'V:' +
    cells
      .map((c) => [c.x, c.y, c.w, c.h].map((v) => Math.round(v * 50)).join(','))
      .sort()
      .join('|')
  );
}
