import { tr } from './i18n';
/** Tamaño de diseño de una historia de Instagram (9:16). Todo se calcula en esta base y se escala al exportar. */
export const BASE_W = 1080;
export const BASE_H = 1920;
export const MAX_MEDIA = 10;
/** En un post (carrusel) caben más fotos: se reparten por las diapositivas. */
export const MAX_POST_MEDIA = 20;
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
  /** Ajustes de color (sin ellos, la foto tal cual). */
  adjust?: Adjust;
  /** Encuadre inteligente: punto de interés encontrado (cara, objeto o lo que destaca). */
  focus?: import('./smart-crop').Focus | null;
  /** false: la persona ha apagado el encuadre inteligente para esta foto. */
  smart?: boolean;
  /** Vídeos: false para no seguir al sujeto (se queda fijo en su posición media). */
  follow?: boolean;
  /** Foto sin fondo (PNG con transparencia) y si se está usando. */
  cutout?: File | null;
  cutoutEl?: HTMLImageElement | null;
  bgRemoved?: boolean;
  /** Dónde se tocó para recortar (null: personas, automático). */
  /** Versión del recorte (para deshacer los retoques de la máscara). */
  cutVer?: number;
  cutPoint?: { x: number; y: number } | null;
  /** Celda que es un marco (con su foto dentro): id de la capa del marco. */
  frameOf?: string;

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
  /** Marco alrededor de todo el collage. */
  frame?: FrameKind;
  frameColor?: string;
}

export type FrameKind = 'none' | 'line' | 'double' | 'polaroid' | 'film' | 'stamp' | 'camera' | 'vhs' | 'tape' | 'stitch' | 'neon';

export const FRAMES: { id: FrameKind; label: string; color: string }[] = [
  { id: 'none', get label() { return tr('MODELS.NO_FRAME'); }, color: '#ffffff' },
  { id: 'line', get label() { return tr('MODELS.THIN_LINE'); }, color: '#ffffff' },
  { id: 'double', get label() { return tr('MODELS.DOUBLE_LINE'); }, color: '#ffffff' },
  { id: 'polaroid', label: 'Polaroid', color: '#fbfaf7' },
  { id: 'film', get label() { return tr('MODELS.FILM_ROLL'); }, color: '#111111' },
  { id: 'stamp', get label() { return tr('COMMON.STAMP'); }, color: '#fbfaf7' },
  { id: 'camera', get label() { return tr('COMMON.CAMERA'); }, color: '#ffffff' },
  { id: 'vhs', get label() { return tr('MODELS.RETRO_VIDEO'); }, color: '#ff9f1c' },
  { id: 'tape', get label() { return tr('MODELS.TAPE'); }, color: '#f6d6a8' },
  { id: 'stitch', get label() { return tr('MODELS.STITCHED'); }, color: '#ffffff' },
  { id: 'neon', get label() { return tr('MODELS.NEON'); }, color: '#ff3fd8' },
];

export function frameDefaultColor(kind: FrameKind | undefined): string {
  return FRAMES.find((f) => f.id === kind)?.color ?? '#ffffff';
}

/** Márgenes extra que deja el marco (en px de la base), por lado. */
export function frameInsets(style: StyleSettings, B: { w: number; h: number }) {
  const u = Math.min(B.w, B.h);
  if (style.frame === 'polaroid') return { l: u * 0.05, t: u * 0.05, r: u * 0.05, b: u * 0.16 };
  if (style.frame === 'film') return { l: u * 0.12, t: 0, r: u * 0.12, b: 0 };
  if (style.frame === 'stamp') return { l: u * 0.085, t: u * 0.085, r: u * 0.085, b: u * 0.085 };
  return { l: 0, t: 0, r: 0, b: 0 };
}

export interface StorySettings {
  durationMode: 'auto' | 'manual';
  manualDuration: number;
  loopVideos: boolean;
  /** Instante elegido como portada del vídeo (null: el primer fotograma). */
  cover?: number | null;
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
  { value: '4:5', get label() { return tr('MODELS.PORTRAIT_4_5'); }, h: 1350, hint: '1080×1350' },
  { value: '3:4', get label() { return tr('MODELS.PORTRAIT_3_4'); }, h: 1440, hint: '1080×1440' },
  { value: '1:1', get label() { return tr('MODELS.SQUARE'); }, h: 1080, hint: '1080×1080' },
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

// ---------------------------------------------------------------------------
// Ajustes de color de cada foto o vídeo
// ---------------------------------------------------------------------------

export interface Adjust {
  /** -100..100 (0 = sin cambio) */
  brightness: number;
  contrast: number;
  saturation: number;
  /** Negativo: más frío (azul); positivo: más cálido (naranja). */
  warmth: number;
  bw: boolean;
}

export const NO_ADJUST: Adjust = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, bw: false };

export function isNeutral(a: Adjust | undefined | null): boolean {
  return !a || (!a.brightness && !a.contrast && !a.saturation && !a.warmth && !a.bw);
}

export const ADJUST_PRESETS: { id: string; label: string; adjust: Adjust }[] = [
  { id: 'none', label: 'Original', adjust: NO_ADJUST },
  { id: 'vivid', get label() { return tr('MODELS.VIVID'); }, adjust: { brightness: 0, contrast: 15, saturation: 35, warmth: 0, bw: false } },
  { id: 'warm', get label() { return tr('MODELS.WARM'); }, adjust: { brightness: 4, contrast: 5, saturation: 10, warmth: 45, bw: false } },
  { id: 'cool', get label() { return tr('MODELS.COOL'); }, adjust: { brightness: 0, contrast: 5, saturation: -5, warmth: -45, bw: false } },
  { id: 'soft', get label() { return tr('MODELS.SOFT'); }, adjust: { brightness: 8, contrast: -22, saturation: -15, warmth: 8, bw: false } },
  { id: 'vintage', label: 'Vintage', adjust: { brightness: 6, contrast: -12, saturation: -35, warmth: 35, bw: false } },
  { id: 'bw', get label() { return tr('MODELS.B_W'); }, adjust: { brightness: 0, contrast: 18, saturation: 0, warmth: 0, bw: true } },
];

// ---------------------------------------------------------------------------
// Textos y emojis encima del collage
// ---------------------------------------------------------------------------

export type TextFont = 'sans' | 'serif' | 'display' | 'hand' | 'script' | 'montserrat' | 'oswald' | 'anton' | 'archivo' | 'syne' | 'righteous' | 'fredoka' | 'comfortaa' | 'lora' | 'dmserif' | 'abril' | 'cinzel' | 'lobster' | 'dancing' | 'greatvibes' | 'satisfy' | 'marker' | 'shadows' | 'amatic' | 'bangers' | 'mono' | 'pixel' | 'monoton';
export type TextStyle = 'plain' | 'shadow' | 'box' | 'outline';
export type TextAlign = 'left' | 'center' | 'right';

export interface TextItem {
  id: string;
  /** Puesto en el orden de las capas (más alto = más delante), junto con las pegatinas. */
  z?: number;
  text: string;
  /** Centro, en fracción del lienzo completo (0..1); en un carrusel puede cruzar diapositivas. */
  x: number;
  y: number;
  /** Tamaño de letra en px de la base (1080 de ancho por diapositiva). */
  size: number;
  /** Radianes. */
  rotation: number;
  font: TextFont;
  color: string;
  style: TextStyle;
  /** Color de la caja o del contorno. */
  boxColor: string;
  align: TextAlign;
  /** Oculto desde las capas. */
  hidden?: boolean;
}

export const TEXT_FONTS: { id: TextFont; label: string; css: string; weight: number }[] = [
  { id: 'sans', get label() { return tr('MODELS.MODERN'); }, css: 'Inter', weight: 700 },
  { id: 'serif', get label() { return tr('MODELS.ELEGANT'); }, css: '"Playfair Display"', weight: 700 },
  { id: 'display', get label() { return tr('MODELS.HEADLINE'); }, css: '"Bebas Neue"', weight: 400 },
  { id: 'hand', get label() { return tr('MODELS.HANDWRITTEN'); }, css: 'Caveat', weight: 700 },
  { id: 'script', get label() { return tr('MODELS.SCRIPT'); }, css: 'Pacifico', weight: 400 },
  { id: 'montserrat', get label() { return tr('MODELS.GEOMETRIC'); }, css: 'Montserrat', weight: 700 },
  { id: 'oswald', get label() { return tr('MODELS.NARROW'); }, css: 'Oswald', weight: 700 },
  { id: 'anton', get label() { return tr('MODELS.IMPACT'); }, css: 'Anton', weight: 400 },
  { id: 'archivo', get label() { return tr('MODELS.HEAVY'); }, css: '"Archivo Black"', weight: 400 },
  { id: 'syne', get label() { return tr('MODELS.WIDE_MODERN'); }, css: 'Syne', weight: 700 },
  { id: 'righteous', label: 'Retro', css: 'Righteous', weight: 400 },
  { id: 'fredoka', get label() { return tr('MODELS.ROUNDED'); }, css: 'Fredoka', weight: 700 },
  { id: 'comfortaa', get label() { return tr('MODELS.SOFT'); }, css: 'Comfortaa', weight: 700 },
  { id: 'lora', get label() { return tr('MODELS.BOOK'); }, css: 'Lora', weight: 700 },
  { id: 'dmserif', get label() { return tr('MODELS.MAGAZINE'); }, css: '"DM Serif Display"', weight: 400 },
  { id: 'abril', get label() { return tr('COMMON.COVER'); }, css: '"Abril Fatface"', weight: 400 },
  { id: 'cinzel', get label() { return tr('MODELS.CLASSIC'); }, css: 'Cinzel', weight: 700 },
  { id: 'lobster', label: 'Lobster', css: 'Lobster', weight: 400 },
  { id: 'dancing', get label() { return tr('MODELS.DANCING'); }, css: '"Dancing Script"', weight: 700 },
  { id: 'greatvibes', get label() { return tr('MODELS.WEDDING'); }, css: '"Great Vibes"', weight: 400 },
  { id: 'satisfy', get label() { return tr('MODELS.SIGNATURE'); }, css: 'Satisfy', weight: 400 },
  { id: 'marker', get label() { return tr('MODELS.MARKER'); }, css: '"Permanent Marker"', weight: 400 },
  { id: 'shadows', get label() { return tr('MODELS.NOTEBOOK'); }, css: '"Shadows Into Light"', weight: 400 },
  { id: 'amatic', get label() { return tr('MODELS.CHALK'); }, css: '"Amatic SC"', weight: 700 },
  { id: 'bangers', get label() { return tr('MODELS.COMIC'); }, css: 'Bangers', weight: 400 },
  { id: 'mono', get label() { return tr('MODELS.TYPEWRITER'); }, css: '"Space Mono"', weight: 700 },
  { id: 'pixel', get label() { return tr('MODELS.PIXEL'); }, css: '"Press Start 2P"', weight: 400 },
  { id: 'monoton', get label() { return tr('MODELS.NEON'); }, css: 'Monoton', weight: 400 },
];

export const EMOJI_FALLBACK = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

export function textFontCss(t: Pick<TextItem, 'font'>, px: number): string {
  const f = TEXT_FONTS.find((x) => x.id === t.font) ?? TEXT_FONTS[0];
  return `${f.weight} ${px.toFixed(1)}px ${f.css}, ${EMOJI_FALLBACK}`;
}

/** Lo que se pinta de una foto: la versión sin fondo si está activada, o la original. */
export function sourceEl(m: MediaItem): HTMLImageElement | HTMLVideoElement {
  return (m.bgRemoved && m.cutoutEl ? m.cutoutEl : m.el) as HTMLImageElement | HTMLVideoElement;
}

// ---------------------------------------------------------------------------
// Capas de foto: fotos libres encima del collage (con o sin fondo)
// ---------------------------------------------------------------------------

export interface Sticker {
  id: string;
  /** Va encima de los textos y emojis (si no, debajo). De antes de `z`. */
  overText?: boolean;
  /** Puesto en el orden de las capas (más alto = más delante), junto con los textos. */
  z?: number;
  /** Foto que se pinta (puede ser la de una celda o una añadida solo para esto). */
  mediaId: string;
  /** Centro, en fracción del lienzo completo (puede cruzar diapositivas). */
  x: number;
  y: number;
  /** Ancho en px de la base. */
  w: number;
  rotation: number;
  shadow: boolean;
  /** Sin fondo (usa el recorte de la foto). */
  cut: boolean;
  /** Qué es: una foto suelta (por defecto), una pegatina o un marco con hueco (con foto dentro). */
  kind?: 'photo' | 'deco' | 'holder';
  /** Pegatina o marco del catálogo. */
  decoId?: string;
  /** Colores elegidos (null: los de serie) y textos cambiados. */
  color?: string | null;
  color2?: string | null;
  texts?: (string | null)[] | null;
  /** Marco con hueco sin brillo, reflejo ni sombras. */
  plain?: boolean;
  /** Oculta (desde las capas): no se ve ni se exporta, pero sigue en el proyecto. */
  hidden?: boolean;
  /** Marco metido en el collage: ocupa un hueco (no va encima). */
  cell?: boolean;
  /** Marco del collage ampliado para llenar su celda (doble toque). */
  fillCell?: boolean;
  /** Foto suelta: trozo elegido (fracciones de la foto) y forma. */
  crop?: { x: number; y: number; w: number; h: number } | null;
  shape?: 'rect' | 'rounded' | 'circle' | 'heart' | 'star';
  /** Marco con hueco: encuadre de la foto de dentro (x, y de -1 a 1; z = zoom) y hueco transparente. */
  inner?: { x: number; y: number; z: number } | null;
  clear?: boolean;
  /** Marcos con varios huecos (tiras de fotomatón): foto y encuadre de los huecos 2.º en adelante. */
  /** Huecos 2.º en adelante: su foto, su encuadre y si está transparente (vacío). */
  extra?: { mediaId: string; inner?: { x: number; y: number; z: number } | null; clear?: boolean }[];
}
