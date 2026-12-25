/**
 * Quitar el fondo de una foto con personas (MediaPipe, modelo «selfie segmenter»,
 * licencia Apache 2.0, ~250 KB). Corre en el navegador; la foto no sale del dispositivo.
 * Devuelve un PNG con transparencia del tamaño original de la foto.
 */

let segmenter: Promise<any | null> | null = null;
let toucher: Promise<any | null> | null = null;

async function load(kind: 'people' | 'touch') {
  try {
    const base = new URL('./', document.baseURI).href;
    const vision = await import('@mediapipe/tasks-vision');
    const files = await vision.FilesetResolver.forVisionTasks(base + 'mediapipe');
    const make = (delegate: 'GPU' | 'CPU') =>
      kind === 'people'
        ? vision.ImageSegmenter.createFromOptions(files, {
            baseOptions: { modelAssetPath: base + 'models/selfie_segmenter.tflite', delegate },
            runningMode: 'IMAGE',
            outputConfidenceMasks: true,
            outputCategoryMask: false,
          })
        : vision.InteractiveSegmenter.createFromOptions(files, {
            baseOptions: { modelAssetPath: base + 'models/magic_touch.tflite', delegate },
            outputConfidenceMasks: true,
            outputCategoryMask: false,
          });
    try {
      return await make('GPU');
    } catch {
      return await make('CPU');
    }
  } catch {
    return null;
  }
}

function getSegmenter(kind: 'people' | 'touch') {
  if (kind === 'people') return (segmenter ??= load('people'));
  return (toucher ??= load('touch'));
}

export class NoPersonError extends Error {}

/**
 * Quita el fondo de la foto. Sin punto: recorta a las personas (NoPersonError si no hay nadie).
 * Con punto (0–1 sobre la foto): recorta lo que haya ahí tocado, sea lo que sea.
 */
export async function removeBackground(
  file: File,
  point?: { x: number; y: number } | null,
  fallback?: HTMLImageElement,
  lasso?: { x: number; y: number }[] | null,
): Promise<File> {
  // Rodeado con el dedo: se toca en el centro de lo rodeado y luego solo vale lo de dentro.
  if (lasso && lasso.length > 2 && !point) point = lassoCenter(lasso);
  const seg = await getSegmenter(point ? 'touch' : 'people');
  if (!seg) throw new Error('No se ha podido cargar el recorte de fondo. Comprueba la conexión la primera vez.');
  // Algunos archivos (p. ej. HEIC en Safari, o fotos que llegan de otro dispositivo) no se pueden
  // decodificar desde el archivo, pero sí están ya en pantalla: entonces se usa esa imagen.
  let bmp: ImageBitmap | null = null;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Safari (y fotos HEIC) a veces no acepta opciones o no decodifica desde el archivo.
    bmp = await createImageBitmap(file).catch(() => null);
  }
  if (!bmp && (!fallback || !fallback.naturalWidth)) throw new Error('No se ha podido leer esta foto.');
  const source: CanvasImageSource = bmp ?? fallback!;
  const W = bmp ? bmp.width : fallback!.naturalWidth;
  const H = bmp ? bmp.height : fallback!.naturalHeight;
  // El modelo trabaja a baja resolución: se le pasa una copia pequeña y la máscara se amplía.
  const k = Math.min(1, 768 / Math.max(W, H));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(W * k));
  small.height = Math.max(1, Math.round(H * k));
  small.getContext('2d')!.drawImage(source, 0, 0, small.width, small.height);

  const result = point ? seg.segment(small, { keypoint: { x: point.x, y: point.y } }) : seg.segment(small);
  const mask = result.confidenceMasks?.[0];
  if (!mask) throw new Error('No se ha podido recortar.');
  const data: Float32Array = mask.getAsFloat32Array();
  const mw: number = mask.width;
  const mh: number = mask.height;

  // Máscara como imagen en escala de grises con transparencia (suavizando el borde).
  const mc = document.createElement('canvas');
  mc.width = mw;
  mc.height = mh;
  const mctx = mc.getContext('2d')!;
  const img = mctx.createImageData(mw, mh);
  // Zona rodeada (si la hay), a la resolución de la máscara.
  let inside: Uint8ClampedArray | null = null;
  let insideCount = 0;
  if (lasso && lasso.length > 2) {
    const pc = document.createElement('canvas');
    pc.width = mw;
    pc.height = mh;
    const pctx = pc.getContext('2d', { willReadFrequently: true })!;
    pctx.beginPath();
    lasso.forEach((p, i) => (i ? pctx.lineTo(p.x * mw, p.y * mh) : pctx.moveTo(p.x * mw, p.y * mh)));
    pctx.closePath();
    pctx.fill();
    const pd = pctx.getImageData(0, 0, mw, mh).data;
    inside = new Uint8ClampedArray(mw * mh);
    for (let i = 0; i < inside.length; i++) {
      inside[i] = pd[i * 4 + 3];
      if (pd[i * 4 + 3] > 127) insideCount++;
    }
  }
  let on = 0;
  let sure = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (v > 0.85) sure++;
    // Curva suave: lo dudoso se difumina, lo claro queda nítido.
    let a = v <= 0.25 ? 0 : v >= 0.75 ? 1 : (v - 0.25) / 0.5;
    if (inside) a *= inside[i] / 255;
    if (a > 0.5) on++;
    img.data[i * 4 + 3] = Math.round(a * 255);
  }
  result.close?.();
  // Si el modelo apenas encuentra nada dentro de lo rodeado, se recorta tal cual lo rodeado.
  if (inside && on < insideCount * 0.15) {
    on = insideCount;
    for (let i = 0; i < inside.length; i++) img.data[i * 4 + 3] = inside[i];
  }
  // Solo personas: si apenas hay zonas claras (solo restos borrosos del fondo), no hay nadie.
  if (!point && !lasso && sure < data.length * 0.02) throw new NoPersonError('No se ha encontrado ninguna persona en esta foto.');
  if (on < data.length * 0.005) {
    if (point) throw new Error('No se ha podido separar eso del fondo. Prueba a tocar más en el centro.');
    throw new NoPersonError('No se ha encontrado ninguna persona en esta foto.');
  }
  mctx.putImageData(img, 0, 0);

  // A tamaño completo: la foto, y encima la máscara recorta (destination-in).
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, 0, 0, W, H);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `blur(${Math.max(0.5, W / 1400).toFixed(2)}px)`;
  ctx.drawImage(mc, 0, 0, W, H);
  bmp?.close();
  const blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
  const name = file.name.replace(/\.[^.]+$/, '') + '-recorte.png';
  return new File([blob], name, { type: 'image/png' });
}

/** Un punto dentro de lo rodeado (el centro, o el más cercano a él que quede dentro). */
function lassoCenter(pts: { x: number; y: number }[]) {
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const inPoly = (x: number, y: number) => {
    let c = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i];
      const b = pts[j];
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  };
  if (inPoly(cx, cy)) return { x: cx, y: cy };
  // Si el centro cae fuera (forma rara), se busca un punto dentro entre el centro y el borde.
  for (const p of pts) {
    for (const t of [0.25, 0.5, 0.75]) {
      const x = cx + (p.x - cx) * t;
      const y = cy + (p.y - cy) * t;
      if (inPoly(x, y)) return { x, y };
    }
  }
  return { x: cx, y: cy };
}

/**
 * Descarga por adelantado (con poca prioridad) los modelos de quitar el fondo, para que la primera
 * vez no haya que esperar la descarga al tocar. Quedan en la caché del navegador / de la app.
 */
let prefetched = false;
export function prefetchCutoutModels() {
  if (prefetched || typeof fetch === 'undefined') return;
  prefetched = true;
  const base = new URL('./', document.baseURI).href;
  for (const f of ['models/magic_touch.tflite', 'models/selfie_segmenter.tflite'])
    fetch(base + f, { priority: 'low' } as RequestInit).catch(() => (prefetched = false));
}

/** Prepara ya el recorte por toque (al elegir una foto): el primer toque responde mucho antes. */
export function warmTouchCutout() {
  void getSegmenter('touch');
}
