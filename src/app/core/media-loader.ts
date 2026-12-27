import { tr, TrError } from './i18n';
import { DEFAULT_TRANSFORM, MediaItem } from './models';

let counter = 0;
const uid = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

export function isSupportedFile(f: File): boolean {
  return f.type.startsWith('image/') || f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm|heic|jpe?g|png|webp|gif|avif)$/i.test(f.name);
}

function makeThumb(source: CanvasImageSource, w: number, h: number): string {
  const size = 120;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const s = Math.max(size / w, size / h);
  // JPEG no tiene transparencia: lo transparente sale blanco, como en la historia (no negro).
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(source, (size - w * s) / 2, (size - h * s) / 2, w * s, h * s);
  return c.toDataURL('image/jpeg', 0.7);
}

async function loadImage(file: File, url: string, id: string): Promise<MediaItem> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    throw new TrError('MEDIA_LOADER.CANNOT_OPEN_IF_IT_IS_HEIC', { p1: file.name });
  }
  return {
    id,
    kind: 'image',
    file,
    name: file.name,
    url,
    width: img.naturalWidth,
    height: img.naturalHeight,
    el: img,
    thumb: makeThumb(img, img.naturalWidth, img.naturalHeight),
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    ease: 'smooth',
    duration: 0,
    trimStart: 0,
    trimEnd: 0,
    hasAudio: false,
    volume: 1,
    audioRanges: [],
    fill: 'freeze',
    offset: 0,
    holds: [],
  };
}

function once(el: HTMLElement, ok: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    el.addEventListener(ok, () => {
      clearTimeout(t);
      resolve();
    }, { once: true });
    el.addEventListener('error', () => {
      clearTimeout(t);
      reject(new Error('error'));
    }, { once: true });
  });
}

async function probeAudio(file: File): Promise<boolean> {
  try {
    // mediabunny se carga solo aquí (cuando hay vídeo): no va en el código de la portada.
    const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny');
    const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
    const track = await input.getPrimaryAudioTrack();
    input.dispose?.();
    return !!track;
  } catch {
    return true; // si no lo sabemos, asumimos que tiene
  }
}

async function loadVideo(file: File, url: string, id: string): Promise<MediaItem> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.setAttribute('playsinline', '');
  v.preload = 'auto';
  v.crossOrigin = 'anonymous';
  v.src = url;
  try {
    await once(v, 'loadeddata');
  } catch {
    throw new TrError('MEDIA_LOADER.YOUR_BROWSER_CANNOT_PLAY', { p1: file.name });
  }
  // Fotograma de portada
  try {
    v.currentTime = Math.min(0.1, (v.duration || 1) / 2);
    await once(v, 'seeked', 4000);
  } catch {
    /* sin portada */
  }
  const hasAudio = await probeAudio(file);
  const duration = isFinite(v.duration) ? v.duration : 0;
  // La miniatura ya está hecha: el vídeo vuelve al principio (si no, el lienzo enseña 0,1 s con el contador en 0,0 s).
  const thumb = makeThumb(v, v.videoWidth, v.videoHeight);
  try {
    if (v.currentTime > 0) {
      v.currentTime = 0;
      await once(v, 'seeked', 2000);
    }
  } catch {
    /* da igual */
  }
  return {
    id,
    kind: 'video',
    file,
    name: file.name,
    url,
    width: v.videoWidth,
    height: v.videoHeight,
    el: v,
    thumb,
    transform: { ...DEFAULT_TRANSFORM },
    keyframes: [],
    ease: 'smooth',
    duration,
    trimStart: 0,
    trimEnd: duration,
    hasAudio,
    volume: 1,
    audioRanges: [],
    fill: 'freeze',
    offset: 0,
    holds: [],
  };
}

export async function loadMedia(file: File, id = uid()): Promise<MediaItem> {
  const url = URL.createObjectURL(file);
  const isVideo = file.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(file.name);
  try {
    return isVideo ? await loadVideo(file, url, id) : await loadImage(file, url, id);
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

export function disposeMedia(m: MediaItem) {
  if (m.el instanceof HTMLVideoElement) {
    m.el.pause();
    m.el.removeAttribute('src');
    m.el.load();
    m.el.remove();
  }
  URL.revokeObjectURL(m.url);
}
