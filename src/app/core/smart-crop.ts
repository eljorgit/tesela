/**
 * Encuadre inteligente: busca en cada foto (o en un fotograma del vídeo) qué es lo importante
 * para centrarlo en su hueco, sin que se corten cabezas.
 *  1. Caras (MediaPipe, modelo BlazeFace, ~230 KB).
 *  2. Si no hay caras, objetos: personas, coches, perros, comida… (MediaPipe, EfficientDet-Lite0, ~4 MB).
 *  3. Si tampoco, lo que más destaca (contraste y color), calculado aquí mismo sin modelo.
 * Todo corre en el navegador; las fotos no salen del dispositivo. Los modelos se sirven desde
 * la propia web (se descargan al compilar) y quedan guardados para usarse sin conexión.
 */

export type FocusKind = 'face' | 'object' | 'salient';

export interface Focus {
  /** Punto de interés en la imagen, de 0 a 1. */
  x: number;
  y: number;
  kind: FocusKind;
  /** Qué ha encontrado (p. ej. «dog»), si es un objeto. */
  label?: string;
}

type Source = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | ImageBitmap;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Los detectores se cargan una sola vez y solo cuando hacen falta.
let loading: Promise<{ face: any; object: any } | null> | null = null;

async function detectors() {
  if (!loading) {
    loading = (async () => {
      try {
        const base = new URL('./', document.baseURI).href;
        const vision = await import('@mediapipe/tasks-vision');
        const files = await vision.FilesetResolver.forVisionTasks(base + 'mediapipe');
        const make = async <T>(fn: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T | null> => {
          try {
            return await fn('GPU');
          } catch {
            try {
              return await fn('CPU');
            } catch {
              return null;
            }
          }
        };
        const face = await make((delegate) =>
          vision.FaceDetector.createFromOptions(files, {
            baseOptions: { modelAssetPath: base + 'models/blaze_face_short_range.tflite', delegate },
            runningMode: 'IMAGE',
            minDetectionConfidence: 0.5,
          }),
        );
        // El de objetos va siempre en CPU: su modelo (int8) en la GPU se crea bien pero luego
        // no encuentra nada en algunos navegadores, y todo acababa en «lo que más destaca».
        const object = await make(() =>
          vision.ObjectDetector.createFromOptions(files, {
            baseOptions: { modelAssetPath: base + 'models/efficientdet_lite0.tflite', delegate: 'CPU' },
            runningMode: 'IMAGE',
            scoreThreshold: 0.35,
            maxResults: 5,
          }),
        );
        return face || object ? { face, object } : null;
      } catch {
        return null;
      }
    })();
  }
  return loading;
}

/** Copia la imagen a un canvas pequeño (más rápido y sirve para vídeos). */
function toCanvas(src: Source, max = 640): HTMLCanvasElement | null {
  const w = src instanceof HTMLVideoElement ? src.videoWidth : (src as HTMLImageElement).naturalWidth || (src as HTMLCanvasElement).width;
  const h = src instanceof HTMLVideoElement ? src.videoHeight : (src as HTMLImageElement).naturalHeight || (src as HTMLCanvasElement).height;
  if (!w || !h) return null;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d')!.drawImage(src as CanvasImageSource, 0, 0, c.width, c.height);
  return c;
}

function union(boxes: Box[]): Box {
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * Lo que más destaca, sin modelo: bordes y color fuertes en una versión de 64 px,
 * con algo de preferencia por el centro (como mira la gente una foto).
 */
export function salientPoint(c: HTMLCanvasElement): { x: number; y: number } {
  const S = 64;
  const s = document.createElement('canvas');
  const k = S / Math.max(c.width, c.height);
  s.width = Math.max(2, Math.round(c.width * k));
  s.height = Math.max(2, Math.round(c.height * k));
  const ctx = s.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(c, 0, 0, s.width, s.height);
  const { data } = ctx.getImageData(0, 0, s.width, s.height);
  const W = s.width;
  const H = s.height;
  const lum = new Float32Array(W * H);
  const sat = new Float32Array(W * H);
  let mr = 0;
  let mg = 0;
  let mb = 0;
  for (let i = 0; i < W * H; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    lum[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
    mr += r;
    mg += g;
    mb += b;
  }
  mr /= W * H;
  mg /= W * H;
  mb /= W * H;
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const gx = lum[i + 1] - lum[i - 1];
      const gy = lum[i + W] - lum[i - W];
      const edge = Math.hypot(gx, gy);
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      // Lo que se sale del color medio de la foto llama la atención.
      const odd = Math.hypot(r - mr, g - mg, b - mb);
      const nx = x / W - 0.5;
      const ny = y / H - 0.5;
      const center = Math.exp(-(nx * nx + ny * ny) / 0.18);
      const w = (edge * 0.6 + odd * 0.6 + sat[i] * 0.3) * center;
      const w2 = w * w; // realza los picos
      sx += x * w2;
      sy += y * w2;
      sw += w2;
    }
  }
  if (!sw) return { x: 0.5, y: 0.5 };
  return { x: sx / sw / W, y: sy / sw / H };
}

/** Algo encontrado en un fotograma: una cara o un objeto (caja en fracción 0..1). */
export interface Subject {
  kind: 'face' | 'object';
  label: string;
  box: Box;
  score: number;
}

const ANIMALS = new Set(['dog', 'cat', 'bird', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'teddy bear']);

/** Todas las caras y objetos de una imagen (para elegir a quién seguir). */
export async function detectAll(src: Source): Promise<{ subjects: Subject[]; canvas: HTMLCanvasElement } | null> {
  const c = toCanvas(src);
  if (!c) return null;
  const det = await detectors();
  const out: Subject[] = [];
  const nb = (b: any): Box => ({ x: b.originX / c.width, y: b.originY / c.height, w: b.width / c.width, h: b.height / c.height });
  try {
    for (const d of det?.face?.detect(c).detections ?? []) out.push({ kind: 'face', label: 'face', box: nb(d.boundingBox), score: d.categories?.[0]?.score ?? 1 });
  } catch {
    /* nada */
  }
  try {
    for (const d of det?.object?.detect(c).detections ?? [])
      out.push({ kind: 'object', label: d.categories?.[0]?.categoryName ?? '', box: nb(d.boundingBox), score: d.categories?.[0]?.score ?? 0 });
  } catch {
    /* nada */
  }
  return { subjects: out, canvas: c };
}

const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** Busca el punto de interés de una foto o del fotograma actual de un vídeo. */
export async function findFocus(src: Source): Promise<Focus | null> {
  const all = await detectAll(src);
  if (!all) return null;
  // Una «cara» poco segura, o que cae encima de un objeto que no es persona ni animal (una taza
  // vista desde arriba…), no cuenta como cara.
  const things = all.subjects.filter((x) => x.kind === 'object' && x.label !== 'person' && !ANIMALS.has(x.label));
  const inside = (f: Box, o: Box) => {
    const w = Math.max(0, Math.min(f.x + f.w, o.x + o.w) - Math.max(f.x, o.x));
    const h = Math.max(0, Math.min(f.y + f.h, o.y + o.h) - Math.max(f.y, o.y));
    return (w * h) / Math.max(1e-6, f.w * f.h);
  };
  const faces = all.subjects.filter(
    (x) => x.kind === 'face' && x.score >= 0.7 && !things.some((o) => o.score >= 0.4 && inside(x.box, o.box) > 0.6),
  );
  if (faces.length) {
    const u = union(faces.map((f) => f.box));
    // Un poco por encima del centro de las caras deja aire para el pelo.
    return { x: u.x + u.w / 2, y: u.y + u.h * 0.42, kind: 'face' };
  }
  const objs = all.subjects.filter((x) => x.kind === 'object');
  if (objs.length) {
    const people = objs.filter((h) => h.label === 'person');
    if (people.length) {
      const u = union(people.map((p) => p.box));
      return { x: u.x + u.w / 2, y: u.y + Math.min(u.h * 0.3, 0.25), kind: 'object', label: 'person' };
    }
    const best = [...objs].sort((a, b) => b.box.w * b.box.h * b.score - a.box.w * a.box.h * a.score)[0];
    return { ...center(best.box), kind: 'object', label: best.label };
  }
  return { ...salientPoint(all.canvas), kind: 'salient' };
}

/**
 * Desplazamiento automático (en fracción del hueco) para que el punto de interés quede lo
 * más centrado posible sin que se vean bordes. `dw`/`dh`: tamaño de la imagen dibujada.
 */
export function focusOffset(f: { x: number; y: number } | null | undefined, w: number, h: number, dw: number, dh: number, rotation = 0) {
  if (!f || !w || !h) return { x: 0, y: 0 };
  // Con la foto girada, el punto se gira igual (en un giro de 90° la cara pasa de un lado a otro),
  // y el margen para moverla es el de la foto ya girada.
  const c = Math.cos(rotation);
  const sn = Math.sin(rotation);
  const px = (f.x - 0.5) * dw;
  const py = (f.y - 0.5) * dh;
  const rx = px * c - py * sn;
  const ry = px * sn + py * c;
  // La celda tiene que quedar entera dentro de la foto girada: sus cuatro esquinas, vistas
  // desde la foto (deshaciendo el giro), caen dentro de ella. (La caja que rodea la foto girada
  // es más grande que la foto: con ella quedaban esquinas vacías a 66°.)
  const fits = (ox: number, oy: number) => {
    for (const [qx, qy] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) {
      const dx = qx - ox;
      const dy = qy - oy;
      const lx = dx * c + dy * sn;
      const ly = -dx * sn + dy * c;
      // (Medio píxel de holgura: con el zoom justo para cubrir, las esquinas tocan el borde y el
      // redondeo decía que ni sin mover cabía, así que la foto no se movía nunca.)
      if (Math.abs(lx) > dw / 2 + 0.5 || Math.abs(ly) > dh / 2 + 0.5) return false;
    }
    return true;
  };
  let ox = -rx;
  let oy = -ry;
  if (!fits(ox, oy)) {
    // Primero se acerca por cada eje por separado (lo que deje la foto), luego en línea recta.
    const along = (fx: (t: number) => [number, number]) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 24; i++) {
        const m = (lo + hi) / 2;
        const [x, y] = fx(m);
        if (fits(x, y)) lo = m;
        else hi = m;
      }
      return fx(lo);
    };
    [ox, oy] = along((t) => [-rx * t, -ry * t]);
    const [x2] = along((t) => [ox + (-rx - ox) * t, oy]);
    ox = x2;
    const [, y2] = along((t) => [ox, oy + (-ry - oy) * t]);
    oy = y2;
  }
  return { x: ox / w, y: oy / h };
}

/** Punto de un seguimiento: segundo del vídeo original y posición del sujeto. */
export interface TrackPoint {
  t: number;
  x: number;
  y: number;
}

export interface VideoFocus extends Focus {
  /** Recorrido del sujeto a lo largo del vídeo (para seguirlo). */
  track?: TrackPoint[];
}

/** Posición del sujeto en el segundo `t` del vídeo (interpolada entre muestras). */
export function trackAt(track: TrackPoint[] | undefined, t: number): { x: number; y: number } | null {
  if (!track?.length) return null;
  if (t <= track[0].t) return track[0];
  const last = track[track.length - 1];
  if (t >= last.t) return last;
  let i = 1;
  while (i < track.length && track[i].t < t) i++;
  const a = track[i - 1];
  const b = track[i];
  const k = (t - a.t) / (b.t - a.t || 1);
  const e = k * k * (3 - 2 * k);
  return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
}

/**
 * Vídeos: mira el tramo recortado cada medio segundo (hasta 40 veces), busca el sujeto y
 * guarda su recorrido suavizado para seguirlo. Si no hay sujeto, lo que más destaca.
 */
export async function findFocusVideo(
  url: string,
  start: number,
  end: number,
  onProgress?: (p: number) => void,
  /** Sujeto elegido: se sigue al que esté más cerca de donde estaba (mismo tipo). */
  target?: { t: number; kind: 'face' | 'object'; label: string; x: number; y: number },
): Promise<VideoFocus | null> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = url;
  try {
    await new Promise<void>((res, rej) => {
      v.onloadeddata = () => res();
      v.onerror = () => rej(new Error('vídeo'));
      setTimeout(() => rej(new Error('tiempo')), 8000);
    });
    const to = Math.min(v.duration || end, end || v.duration);
    const len = Math.max(0.1, to - start);
    const n = Math.max(3, Math.min(40, Math.round(len / 0.5)));
    const samples: (Focus & { t: number })[] = [];
    const times = Array.from({ length: n }, (_, i) => Math.min(v.duration - 0.05, start + (len * (i + 0.5)) / n));
    const at = async (t: number) => {
      await new Promise<void>((res) => {
        v.onseeked = () => res();
        v.currentTime = t;
        setTimeout(res, 1500);
      });
    };
    if (target) {
      // Desde el momento elegido hacia delante y hacia atrás, siguiendo al más cercano.
      const after = times.filter((t) => t >= target.t);
      const before = times.filter((t) => t < target.t).reverse();
      let done = 0;
      for (const list of [after, before]) {
        let prev = { x: target.x, y: target.y };
        for (const t of list) {
          await at(t);
          const all = await detectAll(v);
          const cands = (all?.subjects ?? []).filter((x) => x.kind === target.kind && (x.kind === 'face' || x.label === target.label));
          if (cands.length) {
            const best = cands.map((x) => ({ x, d: Math.hypot(center(x.box).x - prev.x, center(x.box).y - prev.y) })).sort((a, b) => a.d - b.d)[0];
            // Si salta demasiado lejos, probablemente es otra persona: se mantiene la posición.
            if (best.d < 0.35) {
              const p = center(best.x.box);
              prev = { x: p.x, y: target.kind === 'face' ? best.x.box.y + best.x.box.h * 0.42 : p.y };
            }
          }
          samples.push({ ...prev, t, kind: target.kind });
          onProgress?.(++done / n);
        }
      }
      samples.sort((a, b) => a.t - b.t);
    } else {
      for (let i = 0; i < n; i++) {
        await at(times[i]);
        const r = await findFocus(v);
        if (r) samples.push({ ...r, t: times[i] });
        onProgress?.((i + 1) / n);
      }
    }
    if (!samples.length) return null;
    // Se sigue el tipo más fiable que aparezca en al menos un tercio de las muestras.
    const count = (k: FocusKind) => samples.filter((f) => f.kind === k).length;
    const kind: FocusKind = target
      ? target.kind
      : count('face') >= samples.length / 3
        ? 'face'
        : count('object') >= samples.length / 3
          ? 'object'
          : 'salient';
    const pts = samples.filter((f) => f.kind === kind);
    // Suavizado (media móvil de 5) para que el encuadre no tiemble.
    const track: TrackPoint[] = pts.map((p, i) => {
      const win = pts.slice(Math.max(0, i - 2), i + 3);
      return { t: p.t, x: win.reduce((a, q) => a + q.x, 0) / win.length, y: win.reduce((a, q) => a + q.y, 0) / win.length };
    });
    const avg = { x: track.reduce((a, q) => a + q.x, 0) / track.length, y: track.reduce((a, q) => a + q.y, 0) / track.length };
    // Solo merece seguir si el sujeto se mueve de verdad.
    const spread = Math.max(...track.map((q) => Math.hypot(q.x - avg.x, q.y - avg.y)));
    return { ...avg, kind, label: pts.find((p) => p.label)?.label, track: kind !== 'salient' && spread > 0.04 ? track : undefined };
  } catch {
    return null;
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}

/** Nombre en español de lo que detecta el modelo de objetos (los más comunes). */
const LABELS_ES: Record<string, string> = {
  person: 'persona', dog: 'perro', cat: 'gato', car: 'coche', bicycle: 'bici', motorcycle: 'moto', bus: 'autobús',
  truck: 'camión', boat: 'barco', airplane: 'avión', train: 'tren', bird: 'pájaro', horse: 'caballo', cow: 'vaca',
  sheep: 'oveja', elephant: 'elefante', bear: 'oso', zebra: 'cebra', giraffe: 'jirafa', cake: 'tarta', pizza: 'pizza',
  donut: 'dónut', sandwich: 'sándwich', 'hot dog': 'perrito', banana: 'plátano', apple: 'manzana', orange: 'naranja',
  broccoli: 'brócoli', carrot: 'zanahoria', cup: 'taza', 'wine glass': 'copa', bottle: 'botella', bowl: 'cuenco',
  chair: 'silla', couch: 'sofá', bed: 'cama', 'potted plant': 'planta', 'dining table': 'mesa', tv: 'tele',
  laptop: 'portátil', 'cell phone': 'móvil', book: 'libro', clock: 'reloj', vase: 'jarrón', umbrella: 'paraguas',
  handbag: 'bolso', backpack: 'mochila', suitcase: 'maleta', skateboard: 'monopatín', surfboard: 'tabla de surf',
  skis: 'esquís', snowboard: 'snowboard', 'sports ball': 'balón', kite: 'cometa', 'teddy bear': 'peluche', bench: 'banco',
  'traffic light': 'semáforo', 'fire hydrant': 'boca de incendios', 'stop sign': 'señal de stop', face: 'cara',
};

export function labelEs(l?: string): string {
  return l ? (LABELS_ES[l] ?? l) : '';
}

/**
 * ¿Hay una persona en la foto? true / false según los detectores de caras y objetos;
 * null si no se han podido cargar (entonces no se decide nada por esto).
 */
export async function hasPerson(src: Source): Promise<boolean | null> {
  const c = toCanvas(src);
  if (!c) return null;
  const det = await detectors();
  if (!det?.face && !det?.object) return null;
  try {
    if ((det.face?.detect(c).detections ?? []).length) return true;
  } catch {
    /* nada */
  }
  try {
    return (det.object?.detect(c).detections ?? []).some((d: any) => d.categories?.[0]?.categoryName === 'person' && (d.categories?.[0]?.score ?? 0) > 0.3);
  } catch {
    return null;
  }
}
