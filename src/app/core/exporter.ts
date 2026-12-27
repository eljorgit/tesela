import { tr, TrError } from './i18n';
import {
  ALL_FORMATS,
  AudioBufferSink,
  AudioBufferSource,
  BlobSource,
  BufferTarget,
  CanvasSource,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  VideoCodec,
  VideoSample,
  VideoSampleSink,
  canEncodeVideo,
  getFirstEncodableAudioCodec,
  canEncodeAudio,
} from 'mediabunny';
import { Format, MediaItem, slideCount, slideHeight } from './models';
import { Drawable, Scene, renderScene } from './render';
import { frameAt, playSegments, playbackRate } from './timing';

export interface Resolution {
  w: number;
  h: number;
  label: string;
}

/** Resoluciones de cada archivo (una diapositiva) para un formato. */
export function resolutionsFor(f?: Format): Resolution[] {
  const h0 = slideHeight(f);
  const n = slideCount(f);
  const tags: Record<number, string> = { 2160: '4K', 1440: '2K', 1080: 'Full HD', 720: 'HD' };
  return [2160, 1440, 1080, 720].map((w) => {
    const h = Math.round((h0 * w) / 1080 / 2) * 2;
    const base = `${tags[w]} · ${w}×${h}`;
    return { w, h, label: n > 1 ? tr('EXPORTER.IMAGES', { p1: base, p2: n }) : base };
  });
}

export const RESOLUTIONS: Resolution[] = resolutionsFor();

/** Elige la mayor resolución que aprovechan los archivos (los vídeos mandan si los hay). */
export function autoResolution(media: MediaItem[], format?: Format): Resolution {
  const RESOLUTIONS = resolutionsFor(format);
  const videos = media.filter((m) => m.kind === 'video');
  const pool = videos.length ? videos : media;
  const longSide = Math.max(0, ...pool.map((m) => Math.max(m.width, m.height)));
  if (longSide >= 3000) return RESOLUTIONS[0];
  if (longSide >= 2200) return RESOLUTIONS[1];
  if (longSide >= 1600) return RESOLUTIONS[2];
  // Con solo fotos, nunca por debajo del tamaño estándar de Instagram (1080×1920).
  if (!videos.length) return RESOLUTIONS[2];
  return longSide > 0 ? RESOLUTIONS[3] : RESOLUTIONS[2];
}

/** Bitrate muy alto: Instagram recomprime igualmente, así que partimos de la mejor fuente posible. */
export function maxBitrate(w: number, h: number, fps: number): number {
  const pixels = w * h;
  const perPixel = 0.2; // bits por píxel y fotograma (muy alto para H.264)
  return Math.round(Math.min(120e6, Math.max(12e6, pixels * fps * perPixel)));
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { alpha: false })!;
  return { c, ctx };
}

async function imageDrawables(media: MediaItem[]): Promise<Map<string, Drawable | null>> {
  const map = new Map<string, Drawable | null>();
  for (const m of media) {
    if (m.kind !== 'image') continue;
    // A resolución completa y respetando la orientación EXIF (la versión sin fondo, si está activada).
    const cut = m.bgRemoved && m.cutout;
    const bmp = await createImageBitmap(cut || m.file, { imageOrientation: cut ? 'none' : 'from-image' }).catch(() => null);
    const src = bmp ?? (cut && m.cutoutEl ? m.cutoutEl : (m.el as HTMLImageElement));
    const w = bmp ? bmp.width : m.width;
    const h = bmp ? bmp.height : m.height;
    map.set(m.id, { w, h, draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(src, dx, dy, dw, dh) });
  }
  return map;
}

let aacReady: Promise<void> | null = null;
/** Carga (solo si hace falta) el codificador AAC propio. */
function useOwnAac() {
  return (aacReady ??= import('@mediabunny/aac-encoder')
    .then((m) => m.registerAacEncoder())
    .catch(() => {
      aacReady = null;
    }));
}

/** Fotos libres encima, a resolución completa. */
async function stickerDrawables(scene: Scene, map: Map<string, Drawable | null>) {
  for (const s of scene.stickers ?? []) {
    if (!s.file) continue;
    const bmp = await createImageBitmap(s.file, { imageOrientation: 'from-image' }).catch(() => null);
    if (bmp) map.set('stk:' + s.id, { w: bmp.width, h: bmp.height, draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(bmp, dx, dy, dw, dh) });
  }
}

// ---------------------------------------------------------------------------
// Imagen
// ---------------------------------------------------------------------------

export async function exportImage(
  scene: Scene,
  media: MediaItem[],
  res: Resolution,
  format: 'png' | 'jpeg',
  time = 0,
): Promise<Blob[]> {
  const n = slideCount(scene.format);
  const { c, ctx } = makeCanvas(res.w * n, res.h);
  const drawables = await imageDrawables(media);
  await stickerDrawables(scene, drawables);
  // Si hubiera vídeos, se usa el fotograma visible en la vista previa.
  for (const m of media) {
    if (m.kind === 'video') {
      const v = m.el as HTMLVideoElement;
      drawables.set(m.id, { w: v.videoWidth, h: v.videoHeight, draw: (cx, dx, dy, dw, dh) => cx.drawImage(v, dx, dy, dw, dh) });
    }
  }
  // En ese instante (con escenas, la portada es la escena que se ve en él).
  renderScene(ctx, res.w * n, res.h, scene, drawables, false, time);
  // Un carrusel se corta en una imagen por diapositiva.
  const parts = n === 1 ? [c] : Array.from({ length: n }, (_, i) => {
    const s = makeCanvas(res.w, res.h);
    s.ctx.drawImage(c, i * res.w, 0, res.w, res.h, 0, 0, res.w, res.h);
    return s.c;
  });
  return Promise.all(
    parts.map(
      (p) =>
        new Promise<Blob>((resolve, reject) =>
          p.toBlob((b) => (b ? resolve(b) : reject(new TrError('EXPORTER.COULD_NOT_CREATE_THE_IMAGE'))), `image/${format}`, 1),
        ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

export function mergeRanges(ranges: [number, number][], max: number): [number, number][] {
  const r = ranges
    .map(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(max, Math.max(a, b))] as [number, number])
    .filter(([a, b]) => b - a > 0.01)
    .sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const cur of r) {
    const last = out[out.length - 1];
    if (last && cur[0] <= last[1]) last[1] = Math.max(last[1], cur[1]);
    else out.push([...cur]);
  }
  return out;
}

async function decodeSegment(m: MediaItem, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(m.file) });
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return null;
  const first = await track.getFirstTimestamp();
  const start = first + m.trimStart;
  const end = first + m.trimEnd;
  const sink = new AudioBufferSink(track);
  const chunks: { buffer: AudioBuffer; timestamp: number }[] = [];
  for await (const c of sink.buffers(start, end)) chunks.push(c);
  if (!chunks.length) return null;
  const rate = chunks[0].buffer.sampleRate;
  const channels = Math.min(2, Math.max(...chunks.map((c) => c.buffer.numberOfChannels)));
  const length = Math.max(1, Math.ceil((end - start) * rate));
  const seg = ctx.createBuffer(channels, length, rate);
  for (const { buffer, timestamp } of chunks) {
    let offset = Math.round((timestamp - start) * rate);
    for (let ch = 0; ch < channels; ch++) {
      let data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
      let o = offset;
      if (o < 0) {
        data = data.subarray(-o);
        o = 0;
      }
      if (o >= length) continue;
      if (o + data.length > length) data = data.subarray(0, length - o);
      seg.getChannelData(ch).set(data, o);
    }
  }
  return seg;
}

/** Mezcla todas las pistas activas respetando volumen, recorte y franjas. */
export async function mixAudio(videos: MediaItem[], duration: number): Promise<AudioBuffer | null> {
  const active = videos.filter((v) => v.hasAudio && v.volume > 0 && mergeRanges(v.audioRanges, duration).length);
  if (!active.length) return null;
  const sr = 48000;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(duration * sr)), sr);
  let any = false;
  for (const v of active) {
    const seg = await decodeSegment(v, ctx).catch(() => null);
    if (!seg) continue;
    any = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, 0);
    const fade = 0.012;
    for (const [a, b] of mergeRanges(v.audioRanges, duration)) {
      gain.gain.setValueAtTime(0, a);
      gain.gain.linearRampToValueAtTime(v.volume, Math.min(b, a + fade));
      gain.gain.setValueAtTime(v.volume, Math.max(a, b - fade));
      gain.gain.linearRampToValueAtTime(0, b);
    }
    gain.connect(ctx.destination);
    // Suena solo mientras el vídeo avanza (respeta inicio, pausas, bucle y velocidad).
    const rate = playbackRate(v, duration);
    for (const s of playSegments(v, duration)) {
      const src = ctx.createBufferSource();
      src.buffer = seg;
      src.playbackRate.value = rate;
      src.connect(gain);
      src.start(s.t0, s.local0, (s.t1 - s.t0) * rate);
    }
  }
  if (!any) return null;
  return ctx.startRendering();
}

// ---------------------------------------------------------------------------
// Vídeo
// ---------------------------------------------------------------------------

export interface VideoExportOptions {
  res: Resolution;
  fps: number;
  duration: number;
  bitrate: number;
  /** Portada: los primeros fotogramas muestran este instante (así la miniatura sale bonita). */
  cover?: number | null;
}

/** Fotogramas del principio que muestran la portada (≈0,1 s: no se nota al reproducir). */
export const COVER_FRAMES = 3;

export interface VideoExportResult {
  /** Un archivo por diapositiva (carrusel); si no, solo uno. */
  blobs: Blob[];
  blob: Blob;
  codec: string;
  res: Resolution;
  warnings: string[];
}

/** Lo que ya se sabe que este navegador codifica (comprobarlo otra vez a veces se queda colgado). */
const codecCache = new Map<string, VideoCodec | null>();

async function pickVideoCodec(res: Resolution, fps: number, bitrate: number, signal?: AbortSignal): Promise<VideoCodec | null> {
  const key = `${res.w}x${res.h}@${fps}`;
  if (codecCache.has(key)) return codecCache.get(key)!;
  for (const codec of ['avc', 'hevc'] as VideoCodec[]) {
    // Si el navegador no contesta en unos segundos, se da por no disponible (y Cancelar corta al momento).
    const ok = await untilAbort(
      Promise.race([
        canEncodeVideo(codec, { width: res.w, height: res.h, frameRate: fps, quality: new Quality({ bitrate }) }).catch(() => false),
        new Promise<boolean>((r) => setTimeout(() => r(false), 8000)),
      ]),
      signal,
    );
    if (ok) {
      codecCache.set(key, codec);
      return codec;
    }
  }
  return null;
}

/** Espera una promesa, pero sale en cuanto se cancela la exportación. */
function untilAbort<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new ExportCancelled());
  return new Promise<T>((res, rej) => {
    const stop = () => rej(new ExportCancelled());
    signal.addEventListener('abort', stop, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener('abort', stop);
        res(v);
      },
      (e) => {
        signal.removeEventListener('abort', stop);
        rej(e);
      },
    );
  });
}

interface VideoFeed {
  media: MediaItem;
  iter: AsyncGenerator<VideoSample | null, void, unknown>;
  current: VideoSample | null;
  input: Input;
}

export class ExportCancelled extends Error {
  constructor() {
    super(tr('EXPORTER.EXPORT_CANCELLED'));
  }
}

export async function exportVideo(
  scene: Scene,
  media: MediaItem[],
  opts: VideoExportOptions,
  onProgress: (p: number, label: string) => void,
  signal: AbortSignal,
): Promise<VideoExportResult> {
  const warnings: string[] = [];
  const { fps, duration } = opts;
  const n = slideCount(scene.format);
  const RESOLUTIONS = resolutionsFor(scene.format);
  const cover = opts.cover;
  /** Instante de la historia que se pinta en el fotograma i. */
  const tAt = (i: number) => (cover != null && i < COVER_FRAMES ? Math.min(cover, duration) : i / fps);
  let res = opts.res;
  let bitrate = opts.bitrate;

  // 1) Códec: si el dispositivo no puede con la resolución pedida, bajamos un escalón.
  onProgress(0, tr('EXPORTER.CHECKING_THE_CODEC'));
  let codec = await pickVideoCodec(res, fps, bitrate, signal);
  if (!codec) {
    for (const r of RESOLUTIONS.filter((r) => r.w < res.w)) {
      const b = Math.min(bitrate, maxBitrate(r.w, r.h, fps));
      codec = await pickVideoCodec(r, fps, b, signal);
      if (codec) {
        warnings.push(tr('EXPORTER.YOUR_DEVICE_CANNOT_ENCODE_IT_WAS', { p1: res.label, p2: r.label }));
        res = r;
        bitrate = b;
        break;
      }
    }
  }
  if (!codec) throw new TrError('EXPORTER.THIS_BROWSER_CANNOT_ENCODE_MP4_VIDEO');

  // 2) Audio mezclado
  onProgress(0, tr('EXPORTER.MIXING_THE_AUDIO'));
  const videos = media.filter((m) => m.kind === 'video');
  const mixed = await untilAbort(mixAudio(videos, duration), signal);
  let audioCodec: 'aac' | 'opus' | null = null;
  if (mixed) {
    // Sin AAC propio (Firefox, algunos Linux…): se usa un codificador AAC incluido en la web, para
    // que el MP4 suene en todas partes (Opus en MP4 no lo reproducen QuickTime, Windows, Instagram…).
    if (!(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 256e3 }))) await useOwnAac();
    audioCodec = (await getFirstEncodableAudioCodec(['aac', 'opus'], {
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: new Quality({ bitrate: 256e3 }),
    })) as 'aac' | 'opus' | null;
    if (!audioCodec) warnings.push(tr('EXPORTER.THE_BROWSER_CANNOT_ENCODE_AUDIO_THE'));
    else if (audioCodec === 'opus') warnings.push(tr('EXPORTER.AUDIO_IN_OPUS_YOUR_BROWSER_HAS'));
  }

  // 3) Salida: un MP4 por diapositiva (uno solo si no es carrusel), todos del mismo lienzo.
  const { c, ctx } = makeCanvas(res.w * n, res.h);
  const outs = Array.from({ length: n }, () => {
    const slice = n === 1 ? { c, ctx } : makeCanvas(res.w, res.h);
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const videoSource = new CanvasSource(slice.c, {
      codec: codec!,
      quality: new Quality({ bitrate }),
      keyFrameInterval: 2,
    });
    output.addVideoTrack(videoSource, { frameRate: fps });
    let audioSource: AudioBufferSource | null = null;
    if (mixed && audioCodec) {
      audioSource = new AudioBufferSource({ codec: audioCodec, quality: new Quality({ bitrate: audioCodec === 'aac' ? 256e3 : 192e3 }) });
      output.addAudioTrack(audioSource);
    }
    return { slice, output, videoSource, audioSource };
  });
  for (const o of outs) await o.output.start();

  // 4) Fuentes de fotogramas
  const drawables = await imageDrawables(media);
  await stickerDrawables(scene, drawables);
  const feeds: VideoFeed[] = [];
  const total = Math.max(1, Math.round(duration * fps));
  try {
    for (const m of videos) {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(m.file) });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) {
        warnings.push(tr('EXPORTER.CANNOT_DECODE', { p1: m.name }));
        drawables.set(m.id, null);
        continue;
      }
      const first = await track.getFirstTimestamp();
      const sink = new VideoSampleSink(track);
      const timestamps = function* () {
        for (let i = 0; i < total; i++) {
          yield first + m.trimStart + frameAt(m, tAt(i), duration).local;
        }
      };
      const feed: VideoFeed = { media: m, iter: sink.samplesAtTimestamps(timestamps()), current: null, input };
      feeds.push(feed);
      drawables.set(m.id, {
        w: m.width,
        h: m.height,
        draw: (cx, dx, dy, dw, dh) => feed.current?.draw(cx, dx, dy, dw, dh),
      });
    }

    for (const o of outs) {
      if (o.audioSource && mixed) {
        await o.audioSource.add(mixed);
        o.audioSource.close();
      }
    }

    // 5) Render fotograma a fotograma
    for (let i = 0; i < total; i++) {
      if (signal.aborted) throw new ExportCancelled();
      for (const f of feeds) {
        const r = await f.iter.next();
        const s = r.done ? null : r.value;
        if (s) {
          f.current?.close();
          f.current = s;
        }
      }
      renderScene(ctx, res.w * n, res.h, scene, drawables, false, tAt(i));
      for (let s = 0; s < n; s++) {
        const o = outs[s];
        if (n > 1) o.slice.ctx.drawImage(c, s * res.w, 0, res.w, res.h, 0, 0, res.w, res.h);
        await o.videoSource.add(i / fps, 1 / fps);
      }
      onProgress((i + 1) / total, tr('EXPORTER.RENDERING', { p1: i + 1, p2: total }));
    }
    for (const o of outs) o.videoSource.close();
    onProgress(1, tr('EXPORTER.FINISHING'));
    for (const o of outs) await o.output.finalize();
  } catch (e) {
    for (const o of outs) await o.output.cancel().catch(() => undefined);
    throw e;
  } finally {
    for (const f of feeds) {
      f.current?.close();
      await f.iter.return?.(undefined).catch(() => undefined);
      f.input.dispose?.();
    }
  }

  const blobs = outs.map((o) => new Blob([(o.output.target as BufferTarget).buffer!], { type: 'video/mp4' }));
  return { blob: blobs[0], blobs, codec, res, warnings };
}
