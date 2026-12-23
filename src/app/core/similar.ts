/**
 * Fotos parecidas y repetidas (todo en el dispositivo).
 * Con el modelo de MediaPipe (MobileNet, ~4 MB, Apache 2.0) cada foto se convierte en una «huella»
 * que dice qué sale en ella; si no se puede cargar, se usa una huella simple de colores y formas.
 * También mide la nitidez para quedarse con la mejor de cada grupo de repetidas.
 */
import { MediaItem } from './models';

export interface PhotoInfo {
  id: string;
  vec: Float32Array;
  sharp: number;
  /** Miniatura en grises (32×32, centrada y normalizada): para no tomar por repetidas dos fotos que solo se parecen. */
  px?: Float32Array;
}

let embedder: Promise<any | null> | null = null;

function getEmbedder() {
  embedder ??= (async () => {
    try {
      const base = new URL('./', document.baseURI).href;
      const vision = await import('@mediapipe/tasks-vision');
      const files = await vision.FilesetResolver.forVisionTasks(base + 'mediapipe');
      const make = (delegate: 'GPU' | 'CPU') =>
        vision.ImageEmbedder.createFromOptions(files, {
          baseOptions: { modelAssetPath: base + 'models/mobilenet_v3_small.tflite', delegate },
          runningMode: 'IMAGE',
          l2Normalize: true,
          quantize: false,
        });
      try {
        return await make('GPU');
      } catch {
        return await make('CPU');
      }
    } catch {
      return null;
    }
  })();
  return embedder;
}

function canvasOf(src: CanvasImageSource, w: number, h: number, size: number) {
  const k = size / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d', { willReadFrequently: true })!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Nitidez: varianza del laplaciano en gris (más alto = más nítida). */
function sharpness(c: HTMLCanvasElement): number {
  const { width: w, height: h } = c;
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      sum += v;
      sum2 += v * v;
      n++;
    }
  }
  if (!n) return 0;
  const m = sum / n;
  return sum2 / n - m * m;
}

/** Huella simple sin modelo: miniatura 12×12 en color, normalizada. */
function grayVec(c: HTMLCanvasElement): Float32Array {
  const N = 32;
  const t = document.createElement('canvas');
  t.width = N;
  t.height = N;
  const ctx = t.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(c, 0, 0, N, N);
  const d = ctx.getImageData(0, 0, N, N).data;
  const v = new Float32Array(N * N);
  let mean = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) mean += v[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  mean /= v.length;
  let norm = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] -= mean;
    norm += v[i] * v[i];
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

function simpleVec(c: HTMLCanvasElement): Float32Array {
  const t = document.createElement('canvas');
  t.width = 12;
  t.height = 12;
  const ctx = t.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(c, 0, 0, 12, 12);
  const d = ctx.getImageData(0, 0, 12, 12).data;
  const v = new Float32Array(12 * 12 * 3);
  let mean = 0;
  for (let i = 0, j = 0; i < d.length; i += 4) {
    v[j++] = d[i];
    v[j++] = d[i + 1];
    v[j++] = d[i + 2];
  }
  for (const x of v) mean += x;
  mean /= v.length;
  let norm = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] -= mean;
    norm += v[i] * v[i];
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= norm;
  return v;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}

const cache = new Map<string, PhotoInfo>();
let usingModel: boolean | null = null;

/** Huella y nitidez de cada archivo (los vídeos, con su fotograma de portada). */
export async function analyzePhotos(items: MediaItem[], onProgress?: (done: number, total: number) => void): Promise<{ infos: PhotoInfo[]; model: boolean }> {
  const emb = await getEmbedder();
  const model = !!emb;
  if (usingModel !== model) cache.clear();
  usingModel = model;
  const out: PhotoInfo[] = [];
  let done = 0;
  for (const m of items) {
    let info = cache.get(m.id);
    if (!info) {
      const el = m.el as HTMLImageElement | HTMLVideoElement;
      const c = canvasOf(el, m.width, m.height, 256);
      let vec: Float32Array;
      if (emb) {
        try {
          const r = emb.embed(c);
          vec = Float32Array.from(r.embeddings[0].floatEmbedding as number[]);
        } catch {
          vec = simpleVec(c);
        }
      } else vec = simpleVec(c);
      info = { id: m.id, vec, sharp: m.kind === 'image' ? sharpness(c) : 0, px: grayVec(c) };
      cache.set(m.id, info);
      // Ceder al navegador para que no se congele con muchas fotos.
      await new Promise((r) => setTimeout(r, 0));
    }
    out.push(info);
    onProgress?.(++done, items.length);
  }
  return { infos: out, model };
}

/** Grupos de fotos repetidas (casi iguales). Cada grupo: ids, con la más nítida primero. */
export function findDuplicates(infos: PhotoInfo[], kinds: Map<string, string>, model: boolean): string[][] {
  const T = model ? 0.92 : 0.975;
  const photos = infos.filter((p) => kinds.get(p.id) === 'image');
  const parent = photos.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  // Repetidas de verdad: se parecen por el modelo Y casi píxel a píxel (dos capturas de la misma
  // pantalla con distinto texto, o dos fotos del mismo sitio, no lo son). Sin cadenas: cada foto
  // tiene que parecerse a la primera de su grupo.
  const same = (a: PhotoInfo, b: PhotoInfo) => cosine(a.vec, b.vec) >= T && (!a.px || !b.px || cosine(a.px, b.px) >= 0.985);
  for (let i = 0; i < photos.length; i++) {
    for (let j = i + 1; j < photos.length; j++) {
      if (find(j) !== j) continue;
      const root = find(i);
      if (same(photos[root], photos[j]) && same(photos[i], photos[j])) parent[j] = root;
    }
  }
  const groups = new Map<number, PhotoInfo[]>();
  photos.forEach((p, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  });
  return [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => b.sharp - a.sharp).map((p) => p.id));
}

/**
 * Reparte en k grupos de fotos parecidas (k-medias sobre las huellas), sin pasar de `max` por grupo.
 * Devuelve el grupo de cada foto, numerados en el orden en que aparecen.
 */
export function groupBySimilarity(infos: PhotoInfo[], k: number, max: number): number[] {
  const n = infos.length;
  k = Math.max(1, Math.min(k, n));
  if (k === 1) return infos.map(() => 0);
  // Centros iniciales: k-means++ determinista (siempre la más lejana).
  const centers: Float32Array[] = [Float32Array.from(infos[0].vec)];
  while (centers.length < k) {
    let best = 0;
    let bestD = -1;
    infos.forEach((p, i) => {
      const d = Math.min(...centers.map((c) => 1 - cosine(p.vec, c)));
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    });
    centers.push(Float32Array.from(infos[best].vec));
  }
  let assign = new Array<number>(n).fill(0);
  for (let it = 0; it < 15; it++) {
    // Asignación con capacidad: primero las fotos más claras (más cerca de un centro).
    const cap = Math.max(max, Math.ceil(n / k));
    const order = infos
      .map((p, i) => ({ i, sims: centers.map((c) => cosine(p.vec, c)) }))
      .sort((a, b) => Math.max(...b.sims) - Math.max(...a.sims));
    const count = new Array(k).fill(0);
    const next = new Array<number>(n).fill(0);
    for (const o of order) {
      const pref = o.sims.map((s, c) => ({ s, c })).sort((a, b) => b.s - a.s);
      const pick = pref.find((p) => count[p.c] < cap) ?? pref[0];
      next[o.i] = pick.c;
      count[pick.c]++;
    }
    const same = next.every((v, i) => v === assign[i]);
    assign = next;
    // Nuevos centros.
    for (let c = 0; c < k; c++) {
      const members = infos.filter((_, i) => assign[i] === c);
      if (!members.length) continue;
      const v = new Float32Array(members[0].vec.length);
      for (const m of members) for (let d = 0; d < v.length; d++) v[d] += m.vec[d];
      let norm = 0;
      for (const x of v) norm += x * x;
      norm = Math.sqrt(norm) || 1;
      for (let d = 0; d < v.length; d++) v[d] /= norm;
      centers[c] = v;
    }
    if (same) break;
  }
  // Dos fotos casi iguales van siempre juntas: si han caído en grupos distintos, una se pasa
  // al grupo de la otra (cambiándola, si no cabe, por la que menos pinta en ese grupo).
  const cap = Math.max(max, Math.ceil(n / k));
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (assign[i] === assign[j] || cosine(infos[i].vec, infos[j].vec) < 0.95) continue;
      const g = assign[i];
      const size = assign.filter((c) => c === g).length;
      if (size < cap) {
        assign[j] = g;
        continue;
      }
      // Cambio: la del grupo de i que menos se parece a i se va al grupo de j.
      let out = -1;
      let low = 2;
      assign.forEach((c, m) => {
        if (c !== g || m === i) return;
        const sim = cosine(infos[m].vec, infos[i].vec);
        if (sim < low) {
          low = sim;
          out = m;
        }
      });
      if (out >= 0 && low < 0.95) {
        assign[out] = assign[j];
        assign[j] = g;
      }
    }
  // Renumerar por orden de aparición y quitar grupos vacíos.
  const map = new Map<number, number>();
  return assign.map((c) => {
    if (!map.has(c)) map.set(c, map.size);
    return map.get(c)!;
  });
}
