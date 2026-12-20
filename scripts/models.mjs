// Modelos del encuadre inteligente (MediaPipe): se descargan al compilar (en GitHub Actions hay
// internet) y se sirven desde la propia web, para que funcione sin conexión una vez cargados.
// Si no se pueden descargar, la app usa su método sin modelo (lo que más destaca de la foto).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const MODELS = {
  'blaze_face_short_range.tflite':
    'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite',
  'efficientdet_lite0.tflite':
    'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite',
  // Quitar el fondo: personas (automático) y cualquier cosa tocándola.
  'selfie_segmenter.tflite':
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  // Fotos parecidas y repetidas.
  'mobilenet_v3_small.tflite':
    'https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/latest/mobilenet_v3_small.tflite',
  'magic_touch.tflite':
    'https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/latest/magic_touch.tflite',
};
const CACHE = '.cache/models';

export async function fetchModels(outDir) {
  mkdirSync(outDir, { recursive: true });
  let ok = 0;
  for (const [name, url] of Object.entries(MODELS)) {
    const cached = `${CACHE}/${name}`;
    try {
      let buf;
      if (existsSync(cached)) buf = readFileSync(cached);
      else {
        const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        buf = Buffer.from(await r.arrayBuffer());
        mkdirSync(CACHE, { recursive: true });
        writeFileSync(cached, buf);
      }
      writeFileSync(`${outDir}/${name}`, buf);
      ok++;
    } catch (e) {
      console.warn(`⚠ No se pudo descargar el modelo ${name} (${e.message}); el encuadre usará el método sin modelo.`);
    }
  }
  return ok;
}
