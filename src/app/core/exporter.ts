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
} from 'mediabunny';
import { MediaItem } from './models';
import { Drawable, Scene, renderScene } from './render';
import { frameAt, playSegments, playbackRate } from './timing';

export interface Resolution {
  w: number;
  h: number;
  label: string;
}

export const RESOLUTIONS: Resolution[] = [
  { w: 2160, h: 3840, label: '4K · 2160×3840' },
  { w: 1440, h: 2560, label: '2K · 1440×2560' },
  { w: 1080, h: 1920, label: 'Full HD · 1080×1920' },
  { w: 720, h: 1280, label: 'HD · 720×1280' },
];

/** Elige la mayor resolución que aprovechan los archivos (los vídeos mandan si los hay). */
export function autoResolution(media: MediaItem[]): Resolution {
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
    // A resolución completa y respetando la orientación EXIF.
    const bmp = await createImageBitmap(m.file, { imageOrientation: 'from-image' }).catch(() => null);
    const src = bmp ?? (m.el as HTMLImageElement);
    const w = bmp ? bmp.width : m.width;
    const h = bmp ? bmp.height : m.height;
    map.set(m.id, { w, h, draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(src, dx, dy, dw, dh) });
  }
  return map;
}

// ---------------------------------------------------------------------------
// Imagen
// ---------------------------------------------------------------------------

export async function exportImage(
  scene: Scene,
  media: MediaItem[],
  res: Resolution,
  format: 'png' | 'jpeg',
): Promise<Blob> {
  const { c, ctx } = makeCanvas(res.w, res.h);
  const drawables = await imageDrawables(media);
  // Si hubiera vídeos, se usa el fotograma visible en la vista previa.
  for (const m of media) {
    if (m.kind === 'video') {
      const v = m.el as HTMLVideoElement;
      drawables.set(m.id, { w: v.videoWidth, h: v.videoHeight, draw: (cx, dx, dy, dw, dh) => cx.drawImage(v, dx, dy, dw, dh) });
    }
  }
  renderScene(ctx, res.w, res.h, scene, drawables, false);
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), `image/${format}`, 1),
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
}

export interface VideoExportResult {
  blob: Blob;
  codec: string;
  res: Resolution;
  warnings: string[];
}

async function pickVideoCodec(res: Resolution, fps: number, bitrate: number): Promise<VideoCodec | null> {
  for (const codec of ['avc', 'hevc'] as VideoCodec[]) {
    const ok = await canEncodeVideo(codec, {
      width: res.w,
      height: res.h,
      frameRate: fps,
      quality: new Quality({ bitrate }),
    }).catch(() => false);
    if (ok) return codec;
  }
  return null;
}

interface VideoFeed {
  media: MediaItem;
  iter: AsyncGenerator<VideoSample | null, void, unknown>;
  current: VideoSample | null;
  input: Input;
}

export class ExportCancelled extends Error {
  constructor() {
    super('Exportación cancelada');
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
  let res = opts.res;
  let bitrate = opts.bitrate;

  // 1) Códec: si el dispositivo no puede con la resolución pedida, bajamos un escalón.
  onProgress(0, 'Comprobando el códec…');
  let codec = await pickVideoCodec(res, fps, bitrate);
  if (!codec) {
    for (const r of RESOLUTIONS.filter((r) => r.w < res.w)) {
      const b = Math.min(bitrate, maxBitrate(r.w, r.h, fps));
      codec = await pickVideoCodec(r, fps, b);
      if (codec) {
        warnings.push(`Tu dispositivo no codifica ${res.label}; se ha exportado en ${r.label}.`);
        res = r;
        bitrate = b;
        break;
      }
    }
  }
  if (!codec) throw new Error('Este navegador no puede codificar vídeo MP4. Prueba con Chrome o Edge actualizados.');

  // 2) Audio mezclado
  onProgress(0, 'Mezclando el audio…');
  const videos = media.filter((m) => m.kind === 'video');
  const mixed = await mixAudio(videos, duration);
  let audioCodec: 'aac' | 'opus' | null = null;
  if (mixed) {
    audioCodec = (await getFirstEncodableAudioCodec(['aac', 'opus'], {
      numberOfChannels: 2,
      sampleRate: 48000,
      quality: new Quality({ bitrate: 256e3 }),
    })) as 'aac' | 'opus' | null;
    if (!audioCodec) warnings.push('El navegador no puede codificar audio: el vídeo saldrá sin sonido.');
    else if (audioCodec === 'opus') warnings.push('Audio en Opus (tu navegador no tiene AAC).');
  }

  // 3) Salida
  const { c, ctx } = makeCanvas(res.w, res.h);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const videoSource = new CanvasSource(c, {
    codec,
    quality: new Quality({ bitrate }),
    keyFrameInterval: 2,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });
  let audioSource: AudioBufferSource | null = null;
  if (mixed && audioCodec) {
    audioSource = new AudioBufferSource({ codec: audioCodec, quality: new Quality({ bitrate: audioCodec === 'aac' ? 256e3 : 192e3 }) });
    output.addAudioTrack(audioSource);
  }
  await output.start();

  // 4) Fuentes de fotogramas
  const drawables = await imageDrawables(media);
  const feeds: VideoFeed[] = [];
  const total = Math.max(1, Math.round(duration * fps));
  try {
    for (const m of videos) {
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(m.file) });
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) {
        warnings.push(`No se puede decodificar «${m.name}».`);
        drawables.set(m.id, null);
        continue;
      }
      const first = await track.getFirstTimestamp();
      const sink = new VideoSampleSink(track);
      const timestamps = function* () {
        for (let i = 0; i < total; i++) {
          yield first + m.trimStart + frameAt(m, i / fps, duration).local;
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

    if (audioSource && mixed) {
      await audioSource.add(mixed);
      audioSource.close();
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
      renderScene(ctx, res.w, res.h, scene, drawables, false, i / fps);
      await videoSource.add(i / fps, 1 / fps);
      onProgress((i + 1) / total, `Renderizando ${i + 1} / ${total}`);
    }
    videoSource.close();
    onProgress(1, 'Finalizando…');
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => undefined);
    throw e;
  } finally {
    for (const f of feeds) {
      f.current?.close();
      await f.iter.return?.(undefined).catch(() => undefined);
      f.input.dispose?.();
    }
  }

  const buffer = (output.target as BufferTarget).buffer!;
  return { blob: new Blob([buffer], { type: 'video/mp4' }), codec, res, warnings };
}
