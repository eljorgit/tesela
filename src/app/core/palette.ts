/**
 * Colores de tus fotos: saca los colores principales de las fotos y vídeos del collage para
 * proponerlos como fondo, separación o degradado. Todo en el navegador, sin conexión.
 */

type RGB = [number, number, number];

function hex([r, g, b]: RGB) {
  return '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

/** Píxeles de una imagen o del fotograma actual de un vídeo, reducidos a ~40 px. */
function pixels(src: HTMLImageElement | HTMLVideoElement): RGB[] {
  const w = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
  const h = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
  if (!w || !h) return [];
  const k = 40 / Math.max(w, h);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  try {
    ctx.drawImage(src, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const out: RGB[] = [];
    for (let i = 0; i < d.length; i += 4) out.push([d[i], d[i + 1], d[i + 2]]);
    return out;
  } catch {
    return [];
  }
}

const dist2 = (a: RGB, b: RGB) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/** K-medias sencillo: los k colores que mejor resumen los píxeles. */
function kmeans(px: RGB[], k: number): { c: RGB; n: number }[] {
  if (!px.length) return [];
  // Semillas repartidas (k-means++ simplificado y determinista).
  const centers: RGB[] = [px[Math.floor(px.length / 2)]];
  while (centers.length < k) {
    let best = px[0];
    let bd = -1;
    for (let i = 0; i < px.length; i += 7) {
      const d = Math.min(...centers.map((c) => dist2(px[i], c)));
      if (d > bd) {
        bd = d;
        best = px[i];
      }
    }
    centers.push(best);
  }
  let counts = new Array(k).fill(0);
  for (let it = 0; it < 8; it++) {
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (const p of px) {
      let bi = 0;
      let bd = Infinity;
      for (let j = 0; j < k; j++) {
        const d = dist2(p, centers[j]);
        if (d < bd) {
          bd = d;
          bi = j;
        }
      }
      const s = sum[bi];
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
      s[3]++;
    }
    counts = sum.map((s) => s[3]);
    sum.forEach((s, j) => {
      if (s[3]) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
    });
  }
  return centers.map((c, j) => ({ c, n: counts[j] })).filter((x) => x.n > 0);
}

function lum([r, g, b]: RGB) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
function sat([r, g, b]: RGB) {
  const mx = Math.max(r, g, b);
  return mx ? (mx - Math.min(r, g, b)) / mx : 0;
}
function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export interface Palette {
  /** Colores principales (de más a menos presentes), ya con un toque para que sirvan de fondo. */
  colors: string[];
  /** Degradados propuestos (de, a). */
  gradients: { from: string; to: string }[];
}

/** Colores principales de varias fotos o vídeos. */
export function paletteOf(sources: (HTMLImageElement | HTMLVideoElement)[]): Palette {
  const px = sources.flatMap((s) => pixels(s));
  if (!px.length) return { colors: [], gradients: [] };
  const clusters = kmeans(px, 6).sort((a, b) => b.n - a.n);
  // Sin repetir colores casi iguales.
  const picked: RGB[] = [];
  for (const { c } of clusters) if (!picked.some((p) => dist2(p, c) < 900)) picked.push(c);
  // Además de los colores tal cual: una versión oscura y otra clara del más vivo (quedan bien de fondo).
  const vivid = [...picked].sort((a, b) => sat(b) - sat(a))[0];
  const dark = mix(vivid, [12, 12, 16], 0.72);
  const light = mix(vivid, [250, 248, 244], 0.82);
  const colors = [...picked.slice(0, 5), dark, light].map(hex);
  // Degradados: del más oscuro al más claro de los principales, y del vivo a su versión oscura.
  const byLum = [...picked].sort((a, b) => lum(a) - lum(b));
  const gradients = [
    { from: hex(byLum[byLum.length - 1]), to: hex(byLum[0]) },
    { from: hex(vivid), to: hex(dark) },
    { from: hex(light), to: hex(vivid) },
  ];
  if (picked.length > 2) gradients.push({ from: hex(picked[0]), to: hex(picked[1]) });
  return { colors: [...new Set(colors)], gradients };
}
