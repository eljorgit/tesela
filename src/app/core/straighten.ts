/**
 * «Enderezar»: busca cuánto está torcida una foto mirando sus líneas largas (horizonte,
 * edificios, mesas…). Sin IA: gradientes y tensor de estructura por bloques, en el dispositivo.
 */

export interface Tilt {
  /** Grados que está torcida (positivo: baja hacia la derecha). Para enderezar, girar -deg. */
  deg: number;
  /** 0–1: cuánto se fía (líneas claras y que coinciden). */
  conf: number;
}

const MAX = 640;
const BLOCK = 12;
const RANGE = 20; // solo inclinaciones pequeñas: ±20°
const BIN = 0.25;

export function detectTilt(src: CanvasImageSource, sw: number, sh: number): Tilt | null {
  if (!sw || !sh) return null;
  const k = Math.min(1, MAX / Math.max(sw, sh));
  const w = Math.max(32, Math.round(sw * k));
  const h = Math.max(32, Math.round(sh * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(src, 0, 0, w, h);
  } catch {
    return null;
  }
  const px = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];

  const bins = Math.round((2 * RANGE) / BIN) + 1;
  const hist = new Float64Array(bins);
  let total = 0;
  let used = 0;
  const bw = Math.floor((w - 2) / BLOCK);
  const bh = Math.floor((h - 2) / BLOCK);
  const energies: number[] = [];
  const blocks: { e: number; coh: number; dev: number; horiz: boolean }[] = [];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let jxx = 0;
      let jyy = 0;
      let jxy = 0;
      const x0 = 1 + bx * BLOCK;
      const y0 = 1 + by * BLOCK;
      for (let y = y0; y < y0 + BLOCK; y++) {
        const r = y * w;
        for (let x = x0; x < x0 + BLOCK; x++) {
          const i = r + x;
          // Sobel
          const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
          const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
          jxx += gx * gx;
          jyy += gy * gy;
          jxy += gx * gy;
        }
      }
      const e = jxx + jyy;
      if (e <= 0) continue;
      const coh = Math.sqrt((jxx - jyy) ** 2 + 4 * jxy * jxy) / e;
      // Dirección del gradiente; la línea va perpendicular.
      const theta = (0.5 * Math.atan2(2 * jxy, jxx - jyy) * 180) / Math.PI;
      let dev = ((theta % 90) + 90) % 90;
      if (dev > 45) dev -= 90;
      // Gradiente casi vertical = línea casi horizontal (horizonte, mesas): las más fiables.
      const horiz = Math.abs(Math.abs(theta) - 90) < 45;
      energies.push(e);
      blocks.push({ e, coh, dev, horiz });
    }
  }
  if (!blocks.length) return null;
  const sorted = [...energies].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.5)];
  for (const b of blocks) {
    if (b.e < floor || b.coh < 0.55 || Math.abs(b.dev) > RANGE) continue;
    const wgt = Math.sqrt(b.e) * b.coh * b.coh * (b.horiz ? 2 : 1);
    hist[Math.round((b.dev + RANGE) / BIN)] += wgt;
    total += wgt;
    used++;
  }
  if (used < 6 || total <= 0) return null;
  // Suavizado (σ ≈ 0.75°) y pico.
  const sig = 0.75 / BIN;
  const rad = Math.ceil(sig * 3);
  const sm = new Float64Array(bins);
  for (let i = 0; i < bins; i++) {
    let s = 0;
    for (let d = -rad; d <= rad; d++) {
      const j = i + d;
      if (j >= 0 && j < bins) s += hist[j] * Math.exp(-(d * d) / (2 * sig * sig));
    }
    sm[i] = s;
  }
  let best = 0;
  for (let i = 1; i < bins; i++) if (sm[i] > sm[best]) best = i;
  // Afinar con la media ponderada alrededor del pico.
  let num = 0;
  let den = 0;
  for (let d = -6; d <= 6; d++) {
    const j = best + d;
    if (j < 0 || j >= bins) continue;
    num += hist[j] * (j * BIN - RANGE);
    den += hist[j];
  }
  const deg = den ? num / den : best * BIN - RANGE;
  const conf = den / total;
  return { deg, conf };
}

/** Ángulo para enderezar (en grados; null si no hay líneas claras). Dos pasadas: la segunda afina. */
export function straightenDeg(src: CanvasImageSource, sw: number, sh: number): number | null {
  const a = detectTilt(src, sw, sh);
  if (!a || a.conf < MIN_CONF) return null;
  // Se gira por el centro y se recorta lo que sobra (sin bordes en diagonal), y se vuelve a medir.
  const k = Math.min(1, MAX / Math.max(sw, sh));
  const w = Math.round(sw * k);
  const h = Math.round(sh * k);
  const c = document.createElement('canvas');
  c.width = Math.round(w * 0.7);
  c.height = Math.round(h * 0.7);
  const x = c.getContext('2d');
  if (!x) return a.deg;
  x.translate(c.width / 2, c.height / 2);
  x.rotate((-a.deg * Math.PI) / 180);
  x.drawImage(src, -w / 2, -h / 2, w, h);
  const b = detectTilt(c, c.width, c.height);
  const deg = b && b.conf >= MIN_CONF && Math.abs(b.deg) < 3 ? a.deg + b.deg : a.deg;
  // Más de 12° casi nunca es una foto torcida: más bien líneas inclinadas a propósito.
  return Math.abs(deg) > 12 ? null : deg;
}
const MIN_CONF = 0.21;
