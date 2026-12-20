/** Tamaño de diseño de una historia de Instagram (9:16). Todo se calcula en esta base y se escala al exportar. */
export const BASE_W = 1080;
export const BASE_H = 1920;
export const MAX_MEDIA = 10;
/** Máximo de archivos entre todas las historias de un proyecto. */
export const MAX_TOTAL = 100;
export const MAX_STORY_SECONDS = 60;

export type MediaKind = 'image' | 'video';

/** Transformación de un medio dentro de su celda (zoom, giro y desplazamiento). */
export interface CellTransform {
  /** 1 = rellena la celda (cover). <1 deja ver el fondo, >1 amplía. */
  scale: number;
  /** Radianes. */
  rotation: number;
  /** Desplazamiento en fracciones del ancho/alto de la celda. */
  x: number;
  y: number;
}

/** Punto de movimiento: encuadre en un instante de la historia (segundos). */
export interface Keyframe {
  t: number;
  transform: CellTransform;
}

export type Ease = 'smooth' | 'linear';

export interface MediaItem {
  id: string;
  kind: MediaKind;
  file: File;
  name: string;
  url: string;
  /** Dimensiones visibles (ya con la rotación del archivo aplicada). */
  width: number;
  height: number;
  /** Elemento usado para la vista previa. */
  el: HTMLImageElement | HTMLVideoElement;
  thumb: string;
  transform: CellTransform;
  /** Si hay puntos, el encuadre se anima entre ellos (y `transform` se ignora). */
  keyframes: Keyframe[];
  ease: Ease;

  // --- solo vídeo ---
  duration: number;
  trimStart: number;
  trimEnd: number;
  hasAudio: boolean;
  /** 0..1 */
  volume: number;
  /** Franjas (en segundos de la historia) en las que suena este vídeo. */
  audioRanges: [number, number][];
  /** Si dura menos que la historia: congelar, repetir o ajustar la velocidad. */
  fill: import('./timing').FillMode;
  /** Segundo de la historia en el que empieza. */
  offset: number;
  /** Pausas: franjas de la historia en las que el vídeo se queda quieto. */
  holds: [number, number][];
}

export type BackgroundMode = 'white' | 'black' | 'blur' | 'color' | 'gradient';

export interface Gradient {
  from: string;
  to: string;
  /** Grados, como en CSS: 0 = hacia arriba, 180 = hacia abajo. */
  angle: number;
}

export interface StyleSettings {
  background: BackgroundMode;
  color: string;
  /** id del medio usado para el fondo desenfocado (null = el primero). */
  blurSourceId: string | null;
  /** Medidas en píxeles de la base 1080×1920. */
  gap: number;
  padding: number;
  radius: number;
  gradient?: Gradient;
  /** Color entre las fotos (null = se ve el fondo). */
  gapColor?: string | null;
  /** Forma de cada celda en los diseños normales. */
  shape?: import('./shapes').CellShape;
}

export interface StorySettings {
  durationMode: 'auto' | 'manual';
  manualDuration: number;
  loopVideos: boolean;
}

export const DEFAULT_TRANSFORM: CellTransform = { scale: 1, rotation: 0, x: 0, y: 0 };

// ---------------------------------------------------------------------------
// Formato: historia (9:16) o post (cuadrado / vertical), con carrusel.
// ---------------------------------------------------------------------------

export type FormatKind = 'story' | 'post';
export type PostRatio = '1:1' | '4:5' | '3:4';

export interface Format {
  kind: FormatKind;
  ratio: PostRatio;
  /** Diapositivas del carrusel (1 = post normal). Una imagen puede cruzar de una a otra. */
  slides: number;
}

export const MAX_SLIDES = 10;
export const DEFAULT_FORMAT: Format = { kind: 'story', ratio: '4:5', slides: 1 };

export const POST_RATIOS: { value: PostRatio; label: string; h: number; hint: string }[] = [
  { value: '4:5', label: 'Vertical 4:5', h: 1350, hint: '1080×1350' },
  { value: '3:4', label: 'Vertical 3:4', h: 1440, hint: '1080×1440' },
  { value: '1:1', label: 'Cuadrado', h: 1080, hint: '1080×1080' },
];

/** Alto de una diapositiva (o de la historia) en la base de 1080 de ancho. */
export function slideHeight(f: Format | undefined): number {
  if (!f || f.kind === 'story') return BASE_H;
  return POST_RATIOS.find((r) => r.value === f.ratio)?.h ?? 1350;
}

export function slideCount(f: Format | undefined): number {
  return f && f.kind === 'post' ? Math.max(1, Math.min(MAX_SLIDES, f.slides | 0)) : 1;
}

/** Tamaño del lienzo completo en la base: un carrusel es una tira ancha de diapositivas. */
export function baseSize(f: Format | undefined): { w: number; h: number } {
  return { w: BASE_W * slideCount(f), h: slideHeight(f) };
}

export function normalizeFormat(f: Partial<Format> | null | undefined): Format {
  const kind = f?.kind === 'post' ? 'post' : 'story';
  const ratio = POST_RATIOS.some((r) => r.value === f?.ratio) ? (f!.ratio as PostRatio) : '4:5';
  return { kind, ratio, slides: Math.max(1, Math.min(MAX_SLIDES, Math.round(f?.slides ?? 1))) };
}
