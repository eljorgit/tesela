/**
 * Tiempo de cada vídeo dentro de la historia.
 *  - fill: qué hace si dura menos que la historia: congelarse en el último fotograma (por
 *    defecto), repetirse en bucle, o ajustar su velocidad para ocupar toda la historia.
 *  - offset: segundo de la historia en el que empieza (antes muestra el primer fotograma).
 *  - holds: pausas, franjas de la historia en las que el vídeo se queda quieto.
 */
import { MediaItem } from './models';

export type FillMode = 'freeze' | 'loop' | 'stretch';

export interface Timing {
  fill: FillMode;
  offset: number;
  holds: [number, number][];
}

type V = Pick<MediaItem, 'trimStart' | 'trimEnd'> & Partial<Timing>;

const EPS = 0.04;

export function clipLen(m: V) {
  return Math.max(0.05, m.trimEnd - m.trimStart);
}

/** Pausas ordenadas, sin solapes y dentro de la historia, a partir del inicio del vídeo. */
export function cleanHolds(m: V, D: number): [number, number][] {
  const off = m.offset ?? 0;
  const r = (m.holds ?? [])
    .map(([a, b]) => [Math.max(off, Math.min(a, b)), Math.min(D, Math.max(a, b))] as [number, number])
    .filter(([a, b]) => b - a > 0.01)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const h of r) {
    const last = out[out.length - 1];
    if (last && h[0] <= last[1]) last[1] = Math.max(last[1], h[1]);
    else out.push([...h]);
  }
  return out;
}

function holdTime(holds: [number, number][]) {
  return holds.reduce((a, [x, y]) => a + (y - x), 0);
}

/** Velocidad de reproducción (1 = normal; <1 más lento). Solo cambia en modo "ajustar". */
export function playbackRate(m: V, D: number): number {
  if (m.fill !== 'stretch') return 1;
  const avail = D - (m.offset ?? 0) - holdTime(cleanHolds(m, D));
  if (avail <= 0.1) return 1;
  return Math.max(0.1, Math.min(4, clipLen(m) / avail));
}

/** Lo que dura el vídeo en la historia sin ajustar velocidad (para la duración automática). */
export function naturalSpan(m: V, D = Infinity): number {
  return (m.offset ?? 0) + clipLen(m) + holdTime(cleanHolds(m, isFinite(D) ? D : 1e9));
}

export interface FrameAt {
  /** Segundos desde el inicio del recorte. */
  local: number;
  /** ¿Avanza en este instante? (falso antes de empezar, en pausas o tras acabar congelado). */
  moving: boolean;
}

/** Qué fotograma del vídeo se ve en el segundo `t` de una historia de `D` segundos. */
export function frameAt(m: V, t: number, D: number): FrameAt {
  const len = clipLen(m);
  const off = m.offset ?? 0;
  if (t < off) return { local: 0, moving: false };
  const holds = cleanHolds(m, D);
  let paused = 0;
  let inHold = false;
  for (const [a, b] of holds) {
    if (t >= b) paused += b - a;
    else if (t > a) {
      paused += t - a;
      inHold = true;
    }
  }
  const rate = playbackRate(m, D);
  const run = (t - off - paused) * rate;
  if (m.fill === 'loop') return { local: run % len, moving: !inHold };
  const local = Math.min(run, len - EPS);
  return { local, moving: !inHold && run < len - EPS };
}

/**
 * Tramos en los que el vídeo avanza (para el audio): [inicio en la historia, fin, segundo
 * del vídeo al empezar el tramo]. Se cortan en las pausas y en cada repetición del bucle.
 */
export function playSegments(m: V, D: number): { t0: number; t1: number; local0: number }[] {
  const len = clipLen(m);
  const rate = playbackRate(m, D);
  const off = m.offset ?? 0;
  const holds = cleanHolds(m, D);
  // Huecos entre pausas
  const runs: [number, number][] = [];
  let cur = off;
  for (const [a, b] of holds) {
    if (a > cur) runs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < D) runs.push([cur, D]);
  const out: { t0: number; t1: number; local0: number }[] = [];
  let local = 0;
  for (const [a, b] of runs) {
    let t = a;
    while (t < b - 1e-4) {
      if (local >= len - 1e-4) {
        if (m.fill === 'loop') local = 0;
        else return out;
      }
      const left = (len - local) / rate; // segundos de historia hasta acabar el vídeo
      const t1 = Math.min(b, t + left);
      out.push({ t0: t, t1, local0: local });
      local += (t1 - t) * rate;
      t = t1;
    }
  }
  return out;
}
