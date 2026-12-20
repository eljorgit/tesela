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
export async function removeBackground(file: File, point?: { x: number; y: number } | null): Promise<File> {
  const seg = await getSegmenter(point ? 'touch' : 'people');
  if (!seg) throw new Error('No se ha podido cargar el recorte de fondo. Comprueba la conexión la primera vez.');
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const W = bmp.width;
  const H = bmp.height;
  // El modelo trabaja a baja resolución: se le pasa una copia pequeña y la máscara se amplía.
  const k = Math.min(1, 768 / Math.max(W, H));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.round(W * k));
  small.height = Math.max(1, Math.round(H * k));
  small.getContext('2d')!.drawImage(bmp, 0, 0, small.width, small.height);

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
  let on = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    // Curva suave: lo dudoso se difumina, lo claro queda nítido.
    const a = v <= 0.25 ? 0 : v >= 0.75 ? 1 : (v - 0.25) / 0.5;
    if (a > 0.5) on++;
    img.data[i * 4 + 3] = Math.round(a * 255);
  }
  result.close?.();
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
  ctx.drawImage(bmp, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.filter = `blur(${Math.max(0.5, W / 1400).toFixed(2)}px)`;
  ctx.drawImage(mc, 0, 0, W, H);
  bmp.close();
  const blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
  const name = file.name.replace(/\.[^.]+$/, '') + '-recorte.png';
  return new File([blob], name, { type: 'image/png' });
}
