import { Injectable, computed, signal } from '@angular/core';
import { LayoutNode, Preset, cloneLayout, equalize, presetsFor, slidePresets, transpose, visualKey } from './layout';
import { disposeMedia, isSupportedFile, loadMedia } from './media-loader';
import {
  DEFAULT_TRANSFORM,
  MAX_MEDIA,
  MAX_POST_MEDIA,
  MAX_TOTAL,
  MAX_STORY_SECONDS,
  CellTransform,
  Ease,
  MediaItem,
  StorySettings,
  StyleSettings,
  DEFAULT_FORMAT,
  sourceEl,
  Sticker,
  Adjust,
  Format,
  NO_ADJUST,
  TEXT_FONTS,
  TextItem,
  textFontCss,
  baseSize,
  normalizeFormat,
  slideCount,
} from './models';
import { Drawable, Scene, SceneSegment, TRANSITION_S, TransitionKind, transitionLen, containScale, renderScene, sceneGeometry, segmentScene, transformAt, SceneItem } from './render';
import { FillMode, frameAt, naturalSpan, playbackRate } from './timing';
import { Subject, VideoFocus, findFocus, findFocusVideo, hasPerson, trackAt } from './smart-crop';
import { Template, clearTemplateFromUrl, loadTemplates, sameFormat, saveTemplates, templateFromUrl } from './templates';
import {
  ProjectSummary,
  askPersistentStorage,
  collectFiles,
  currentProjectId,
  deleteProject,
  listProjects,
  loadProject,
  putFile,
  renameProject,
  saveProject,
  setCurrentProject,
  storageUse,
} from './persistence';
import { previewDrawable } from './frame-cache';
import { lang, onLangChange, tr } from './i18n';
import { NoPersonError, removeBackground, prefetchCutoutModels } from './cutout';
import { holderCanvas, holderDef, holderThumb, stickerCanvas, forgetDecorCanvases } from './decor';
import { holePath } from './holders';
import { alphaBox, croppedCanvas, shapeSvgPath } from './crop-shape';
import { straightenDeg } from './straighten';
import { watchErrors } from './report';
import { n1 } from './format';
import { startTracking, track } from './stats';
import { CellShape, CreativeKind, CreativeLayout, creativeSupports } from './shapes';

/** El estilo con el que empieza cada proyecto nuevo. */
function defaultStyle(): StyleSettings {
  return {
    background: 'white',
    color: '#111111',
    blurSourceId: null,
    gap: 0,
    padding: 0,
    radius: 0,
    shape: 'rect',
  };
}

export interface NoticeAction {
  label: string;
  /** Es el «Deshacer» de un cambio (con un diálogo abierto, esos avisos esperan a que se cierre). */
  undo?: boolean;
  icon?: string;
  run: () => void;
  /** Mientras dé true, el aviso sigue; cuando ya no se puede deshacer, se quita solo. */
  alive?: () => boolean;
}

export interface Notice {
  /** El texto, o cómo sacarlo: así un aviso que sigue en pantalla cambia de idioma con la página. */
  text: string | (() => string);
  action?: NoticeAction;
}

function readFormat(): Format {
  try {
    const v = localStorage.getItem('tesela.format');
    return v ? normalizeFormat(JSON.parse(v)) : { ...DEFAULT_FORMAT };
  } catch {
    return { ...DEFAULT_FORMAT };
  }
}

function readPref(key: string, def: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? def : v === 'true';
  } catch {
    return def;
  }
}

/** Distancia (s) para considerar que el tiempo actual está sobre un punto. */
const KF_SNAP = 0.12;
/** Fotos por historia al repartir automáticamente. */
const DEFAULT_PER_STORY = 5;

export type PanelTab = 'layouts' | 'style' | 'text' | 'audio' | 'cell';

/**
 * Estado del editor. Los objetos MediaItem y el árbol de diseño se mutan en sitio
 * (gestos a 60 fps) y se avisa con `touch()` para que la vista se actualice.
 */
/**
 * Forma fija de un valor para compararlo: claves en orden, sin vacíos y con los números
 * redondeados (un enlace de plantilla no guarda todos los decimales ni los campos vacíos).
 */
function canon(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (x === null || x === undefined) return undefined;
    if (typeof x === 'number') return Math.round(x * 1000) / 1000;
    if (Array.isArray(x)) return x.map(norm);
    if (typeof x === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(x as object).sort()) {
        const n = norm((x as Record<string, unknown>)[k]);
        if (n !== undefined && n !== false && n !== '') o[k] = n;
      }
      return o;
    }
    return x;
  };
  return JSON.stringify(norm(v) ?? null);
}

type ProjectStep = { run: () => (() => void) | void; depth: number[] };

@Injectable({ providedIn: 'root' })
export class EditorStore {
  readonly media = signal<MediaItem[]>([]);
  readonly layout = signal<LayoutNode>({ kind: 'leaf', slot: 0 });
  readonly presetId = signal<string>('L');
  readonly creative = signal<CreativeLayout | null>(null);
  readonly style = signal<StyleSettings>(defaultStyle());
  readonly story = signal<StorySettings>({ durationMode: 'auto', manualDuration: 15, loopVideos: true });
  readonly selectedId = signal<string | null>(null);
  readonly tab = signal<PanelTab>('layouts');
  readonly loading = signal(false);
  /** Capa con la interfaz de Instagram encima del lienzo (solo para ver; no se exporta). */
  readonly igOverlay = signal<boolean>(readPref('tesela.igOverlay', true));

  toggleIgOverlay() {
    this.igOverlay.update((v) => !v);
    try {
      localStorage.setItem('tesela.igOverlay', String(this.igOverlay()));
    } catch {
      /* sin almacenamiento */
    }
  }

  // -------------------------------------------------------------------------
  // Plantillas propias
  // -------------------------------------------------------------------------

  readonly templates = signal<Template[]>(loadTemplates());

  private setTemplates(list: Template[]) {
    this.templates.set(list);
    saveTemplates(list);
  }

  saveTemplate(name: string) {
    const t: Template = {
      id: `t${Date.now().toString(36)}`,
      name: name.trim() || `${tr('COMMON.TEMPLATE')} ${this.templates().length + 1}`,
      count: this.media().length,
      layout: JSON.parse(JSON.stringify(this.layout())),
      creative: this.creative() ? { ...this.creative()! } : null,
      style: { ...this.style(), blurSourceId: null },
      format: { ...this.format() },
      createdAt: Date.now(),
    };
    this.setTemplates([t, ...this.templates()]);
    // El nombre es del usuario: no se traduce (una plantilla «Rosa» no pasa a «Rose»).
    this.notify(() => tr('STORE.TEMPLATE_SAVED', { p1: t.name }));
  }

  applyTemplate(t: Template) {
    if (t.count !== this.media().length || !sameFormat(t.format, this.format())) return;
    this.layout.set(JSON.parse(JSON.stringify(t.layout)));
    this.creative.set(t.creative ? { ...t.creative } : null);
    // Si la plantilla es uno de los diseños de la lista, queda marcado.
    // (Comparado sin los decimales que un enlace no guarda: si no, la de un enlace no se reconocía.)
    const json = canon(t.layout);
    const match = t.creative ? undefined : this.presets().find((p) => canon(p.node) === json);
    this.presetId.set(match?.id ?? '');
    if (match) this.layout.set(cloneLayout(match.node));
    this.style.set({ ...t.style, blurSourceId: null });
    this.touch();
  }

  /** Borra una plantilla, con «Deshacer» en el aviso por si fue sin querer. */
  deleteTemplate(id: string) {
    const before = this.templates();
    const t = before.find((x) => x.id === id);
    this.setTemplates(before.filter((x) => x.id !== id));
    if (t)
      this.notify(() => tr('STORE.TEMPLATE_DELETED', { p1: t.name }), {
        get label() {
          return tr('COMMON.UNDO');
        },
        undo: true,
        icon: 'bi bi-arrow-counterclockwise',
        run: () => this.setTemplates(before),
      });
  }

  renameTemplate(id: string, name: string) {
    this.setTemplates(this.templates().map((t) => (t.id === id ? { ...t, name: name.trim() || t.name } : t)));
  }

  /** Si la página se abrió con un enlace de plantilla, la guarda aquí. */
  importTemplateFromUrl() {
    const t = templateFromUrl();
    if (!t) return;
    clearTemplateFromUrl();
    if (t === 'bad') {
      this.notify(() => tr('STORE.THE_TEMPLATE_LINK_IS_INCOMPLETE_OR'));
      return;
    }
    const exists = this.templates().some(
      // Igual del todo (diseño, colores y estilo): si cambia algo, es otra plantilla.
      (x) =>
        x.name === t.name &&
        x.count === t.count &&
        sameFormat(x.format, t.format) &&
        canon(x.layout) === canon(t.layout) &&
        canon(x.creative) === canon(t.creative) &&
        canon({ ...x.style, blurSourceId: null }) === canon({ ...t.style, blurSourceId: null }),
    );
    if (exists) {
      this.notify(() => tr('STORE.YOU_ALREADY_HAD_THE_TEMPLATE', { p1: t.name }));
      return;
    }
    this.setTemplates([{ ...t, id: `t${Date.now().toString(36)}`, createdAt: Date.now() }, ...this.templates()]);
    // El nombre no se traduce (es del usuario).
    this.notify(() =>
      tr(t.count === 1 ? 'STORE.TEMPLATE_ADDED_TO_YOUR_TEMPLATES_FOR' : 'STORE.TEMPLATE_ADDED_TO_YOUR_TEMPLATES_FOR_2', { p1: t.name, p2: String(t.count) }),
    );
  }

  /** Vista previa a pantalla completa. */
  readonly previewing = signal(false);
  readonly messages = signal<Notice[]>([]);

  /** Se incrementa en cada mutación en sitio. */
  readonly version = signal(0);

  // Reproducción
  readonly playing = signal(false);
  readonly time = signal(0);

  /** Fotos y vídeos que van dentro de marcos con hueco (y no están ya en el collage). */
  readonly holderMedia = computed(() => {
    this.version();
    const inCells = new Set(this.media().map((m) => m.id));
    const ids = [
      ...new Set(
        this.stickers()
          .flatMap((s) =>
            s.kind === 'holder'
              ? [s.mediaId, ...(s.extra ?? []).map((e) => e.mediaId)]
              : // Vídeos sueltos encima: también se reproducen y se exportan.
                !s.kind && !s.hidden && this.registry.get(s.mediaId)?.kind === 'video'
                ? [s.mediaId]
                : [],
          )
          .filter(Boolean),
      ),
    ];
    return ids.filter((id) => !inCells.has(id)).map((id) => this.registry.get(id)).filter((m): m is MediaItem => !!m);
  });
  /** Todo lo que se pinta: las celdas y lo de dentro de los marcos. */
  readonly renderMedia = computed(() => [...this.media(), ...this.holderMedia()]);
  readonly videos = computed(() => this.renderMedia().filter((m) => m.kind === 'video'));
  readonly hasVideo = computed(() => this.videos().length > 0);
  readonly presets = computed<Preset[]>(() => this.presetsOf(this.media().length));

  /** Formato del proyecto: historia, o post (cuadrado/vertical, con carrusel). */
  readonly format = signal<Format>(readFormat());
  readonly base = computed(() => baseSize(this.format()));
  readonly isPost = computed(() => this.format().kind === 'post');
  /** Mientras una ventana tiene su propio deshacer (quitar el fondo), Ctrl+Z va a ella. */
  localUndo: { undo(): void; redo(): void } | null = null;

  /** Zoom de la vista del lienzo (no cambia el resultado): 1 = que quepa entero. */
  readonly viewZoom = signal(1);
  setViewZoom(z: number) {
    this.viewZoom.set(Math.round(Math.max(1, Math.min(4, z)) * 100) / 100);
  }

  /** Fotos del collage ocultas desde las capas: dónde estaban y el diseño de antes. */
  readonly parked = signal<{ id: string; at: number; layout: LayoutNode; presetId: string; creative: CreativeLayout | null }[]>([]);

  /** Oculta una foto del collage: el collage pasa a tener una menos (la foto no se borra). */
  hideCell(id: string) {
    const i = this.media().findIndex((m) => m.id === id);
    if (i < 0 || this.media().length <= 1) return;
    this.pause();
    this.parked.update((l) => [...l, { id, at: i, layout: cloneLayout(this.layout()), presetId: this.presetId(), creative: this.creative() }]);
    this.media.update((l) => l.filter((m) => m.id !== id));
    if (this.selectedId() === id) this.selectedId.set(null);
    this.relayout();
  }

  private blanks = new Map<string, HTMLImageElement>();
  /** Lienzo vacío (transparente) con la proporción dada: el «dibujo» de un vídeo suelto. */
  private blankArt(w: number, h: number) {
    const k = w + 'x' + h;
    let c = this.blanks.get(k);
    if (!c) {
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(w / 10));
      cv.height = Math.max(1, Math.round(h / 10));
      c = cv as unknown as HTMLImageElement;
      this.blanks.set(k, c);
    }
    return c;
  }

  /** Lo que necesita el dibujo para pintar un marco dentro de una celda. */
  private frameInfo(stickerId: string): SceneItem['frame'] {
    const s = this.stickers().find((x) => x.id === stickerId);
    const hd = s ? holderDef(s.decoId!) : undefined;
    if (!s || !hd) return undefined;
    const holes = [hd.hole, ...(hd.holes ?? [])];
    return {
      el: (this.layerArt.get(s.id)?.canvas as CanvasImageSource | undefined) ?? null,
      vw: hd.w,
      vh: hd.h,
      slots: holes.map((h, i) => ({
        path: holePath(h),
        x: h.x,
        y: h.y,
        w: h.w,
        h: h.h,
        mediaId: i ? s.extra?.[i - 1]?.mediaId : s.mediaId,
        inner: i ? s.extra?.[i - 1]?.inner : s.inner,
        empty: !(i ? s.extra?.[i - 1]?.clear : s.clear),
      })),
      empty: !s.clear,
      size: Math.max(0.05, s.w / 620),
      rot: s.rotation || 0,
      fill: !!s.fillCell,
    };
  }

  /** La celda que representa un marco metido en el collage. */
  private frameProxy(s: Sticker): MediaItem {
    const id = 'frame:' + s.id;
    const old = this.registry.get(id);
    if (old) return old;
    const hd = holderDef(s.decoId!);
    const el = document.createElement('canvas');
    el.width = hd?.w ?? 100;
    el.height = hd?.h ?? 100;
    const m: MediaItem = {
      id,
      kind: 'image',
      file: new File([], 'marco.png', { type: 'image/png' }),
      name: hd?.label ?? tr('COMMON.FRAME'),
      url: '',
      width: hd?.w ?? 100,
      height: hd?.h ?? 100,
      el: el as unknown as HTMLImageElement,
      thumb: hd ? holderThumb(hd) : '',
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
      frameOf: s.id,
      smart: false,
    };
    this.registry.set(id, m);
    return m;
  }

  /** Mete un marco en el collage: ocupa un hueco y se ve entero, con su foto dentro. */
  frameToCell(stickerId: string, at?: number) {
    const s = this.stickers().find((x) => x.id === stickerId);
    if (!s || s.kind !== 'holder' || this.media().length >= this.maxMedia()) return;
    this.pause();
    const m = this.frameProxy(s);
    this.stickers.update((l) => l.map((x) => (x.id === stickerId ? { ...x, cell: true, hidden: false } : x)));
    if (this.selectedStickerId() === stickerId) this.selectedStickerId.set(null);
    this.media.update((l) => {
      const n = l.filter((x) => x.id !== m.id);
      n.splice(at === undefined ? n.length : Math.max(0, Math.min(n.length, at)), 0, m);
      return n;
    });
    this.relayout();
  }

  /** Saca una foto del collage y la pone encima como capa suelta (en la posición `to`). */
  cellToLayer(id: string, to?: number): string | null {
    if (this.media().length <= 1 || !this.media().some((m) => m.id === id)) return null;
    // Un marco del collage vuelve a ser capa (la misma, con su foto).
    const fm = this.registry.get(id)?.frameOf;
    if (fm) {
      this.pause();
      this.media.update((l) => l.filter((m) => m.id !== id));
      this.stickers.update((l) => {
        const n = l.filter((x) => x.id !== fm);
        const s = l.find((x) => x.id === fm);
        if (!s) return l;
        n.splice(to === undefined ? n.length : Math.max(0, Math.min(n.length, to)), 0, { ...s, cell: false });
        return n;
      });
      this.relayout();
      return fm;
    }
    this.pause();
    this.media.update((l) => l.filter((m) => m.id !== id));
    if (this.selectedId() === id) this.selectedId.set(null);
    const s = this.newSticker(id, false);
    this.stickers.update((l) => {
      const n = [...l];
      n.splice(to === undefined ? n.length : Math.max(0, Math.min(n.length, to)), 0, s);
      return n;
    });
    this.relayout();
    return s.id;
  }

  /** Una foto suelta vuelve al collage (en la posición `at`; el collage pasa a una más). */
  layerToCell(stickerId: string, at?: number) {
    const s = this.stickers().find((x) => x.id === stickerId);
    const m = s && !s.kind ? this.registry.get(s.mediaId) : undefined;
    if (!s || !m || this.media().length >= this.maxMedia()) return;
    this.pause();
    this.stickers.update((l) => l.filter((x) => x.id !== stickerId));
    if (this.selectedStickerId() === stickerId) this.selectedStickerId.set(null);
    if (!this.media().some((x) => x.id === m.id)) {
      this.media.update((l) => {
        const n = [...l];
        n.splice(at === undefined ? n.length : Math.max(0, Math.min(n.length, at)), 0, m);
        return n;
      });
    }
    this.relayout();
  }

  /** Cambia una foto de sitio dentro del collage (el diseño no cambia). */
  moveCell(id: string, to: number) {
    const l = [...this.media()];
    const i = l.findIndex((m) => m.id === id);
    if (i < 0) return;
    const [m] = l.splice(i, 1);
    l.splice(Math.max(0, Math.min(l.length, to)), 0, m);
    this.media.set(l);
    this.touch();
  }

  /** La vuelve a poner donde estaba y, si cuadra, con el diseño que tenía. */
  showCell(id: string) {
    const p = this.parked().find((x) => x.id === id);
    const m = this.registry.get(id);
    if (!p || !m) return;
    this.parked.update((l) => l.filter((x) => x.id !== id));
    this.media.update((l) => {
      const n = [...l];
      n.splice(Math.min(p.at, n.length), 0, m);
      return n;
    });
    const count = (l: LayoutNode): number => (l.kind === 'leaf' ? 1 : l.children.reduce((a, c) => a + count(c), 0));
    if (count(p.layout) === this.media().length) {
      this.layout.set(cloneLayout(p.layout));
      this.presetId.set(p.presetId);
      this.creative.set(p.creative);
      this.touch();
    } else this.relayout();
  }

  /** Recibir desde otro dispositivo: la ventana del QR y qué hacer con lo que llegue. */
  readonly receiveOpen = signal(false);
  receiveHandler: ((files: File[]) => void) | null = null;
  receiveInto(handler: ((files: File[]) => void) | null) {
    this.receiveHandler = handler;
    this.receiveOpen.set(true);
  }
  /** Cuántas fotos caben: 10 en una historia, 20 en un post. */
  readonly maxMedia = computed(() => (this.isPost() ? MAX_POST_MEDIA : MAX_MEDIA));
  readonly slides = computed(() => slideCount(this.format()));
  /** «historia» o «post», para los textos. */
  readonly unit = computed(() => (this.isPost() ? 'post' : tr('COMMON.STORY_2')));
  readonly units = computed(() => (this.isPost() ? 'posts' : tr('COMMON.STORIES')));

  presetsOf(n: number): Preset[] {
    const extra = slidePresets(n, this.slides());
    // En un carrusel, los diseños pensados para una sola imagen no encajan con los cortes.
    if (extra.length) return extra.slice(0, 40);
    const seen = new Set(extra.map((p) => visualKey(p.node)));
    return [...extra, ...presetsFor(n).filter((p) => !seen.has(visualKey(p.node)))].slice(0, 30);
  }

  setFormat(f: Partial<Format>) {
    const prev = this.format();
    const next = normalizeFormat({ ...prev, ...f });
    if (JSON.stringify(prev) === JSON.stringify(next)) return;
    this.format.set(next);
    try {
      localStorage.setItem('tesela.format', JSON.stringify(next));
    } catch {
      /* sin almacenamiento */
    }
    // Con otro número de diapositivas, el primer diseño de la lista encaja con los cortes.
    if (this.media().length && !this.creative() && slideCount(prev) !== slideCount(next)) {
      const p = this.presets()[0];
      if (p) this.applyPreset(p);
    }
    this.touch();
  }
  // equal: false → cada mutación (version) refresca a quien lo lea, aunque sea el mismo objeto.
  readonly selected = computed(
    () => {
      this.version();
      return this.media().find((m) => m.id === this.selectedId()) ?? null;
    },
    { equal: () => false },
  );

  readonly autoDuration = computed(() => {
    this.version();
    const v = this.videos();
    if (!v.length) return 0;
    // Lo que tarda el vídeo más largo, contando su inicio y sus pausas.
    return Math.min(MAX_STORY_SECONDS, Math.max(...v.map((m) => naturalSpan(m))));
  });

  /** Sale vídeo (MP4) si hay algún vídeo o si hay escenas, aunque todo sean fotos. */
  readonly isVideo = computed(() => this.hasVideo() || this.scenes().length > 1);

  readonly duration = computed(() => {
    const s = this.story();
    if (!this.isVideo()) return 0;
    let d = !this.hasVideo() || s.durationMode === 'manual' ? s.manualDuration : this.autoDuration();
    // Que se vea entera la última escena.
    const sc = this.scenes();
    if (sc.length > 1) d = Math.max(d, sc[sc.length - 1].start + TRANSITION_S + 1);
    return Math.max(0.5, Math.min(MAX_STORY_SECONDS, d));
  });

  // ---- Escenas: la historia cambia de diseño en ciertos segundos ----

  /** Todas las escenas (vacío = una sola, la de siempre). La que se edita vive en layout/creative. */
  readonly scenes = signal<SceneSegment[]>([]);
  readonly editingScene = signal(0);

  /** Escenas con la que se está editando ya al día. */
  private liveScenes(): SceneSegment[] {
    const i = this.editingScene();
    return this.scenes().map((s, j) => (j === i ? { ...s, layout: this.layout(), creative: this.creative(), presetId: this.presetId(), shape: this.style().shape } : s));
  }

  /** La escena que se está editando, tal como se ve (para el lienzo y sus barras). */
  readonly editScene = computed<Scene>(() => {
    const sc = this.scene();
    const seg = sc.segments?.[this.editingScene()];
    return seg ? segmentScene(sc, seg) : sc;
  });

  private syncScene() {
    if (this.scenes().length) this.scenes.set(this.liveScenes());
  }

  /** Añade una escena que empieza en el momento actual (o un poco después de la última). */
  addScene() {
    this.pause();
    const cur = this.liveScenes();
    const base: SceneSegment[] = cur.length
      ? cur
      : [{ start: 0, layout: cloneLayout(this.layout()), presetId: this.presetId(), creative: this.creative(), focus: null, transition: 'cut', shape: this.style().shape }];
    const last = base[base.length - 1].start;
    if (!this.hasVideo() && this.story().manualDuration < last + 4) this.setStory({ manualDuration: Math.min(MAX_STORY_SECONDS, last + 6) });
    const dur = this.isVideo() ? this.duration() : this.story().manualDuration;
    let start = Math.max(this.clock, last + 1.5);
    if (start > dur - 1) start = Math.min(last + 1.5, MAX_STORY_SECONDS - 1);
    const n = this.media().length;
    // La nueva escena estrena otro diseño de la lista, para que se note el cambio.
    const list = this.presetsOf(n);
    const pick = list[Math.min(list.length - 1, base.length)] ?? list[0];
    const seg: SceneSegment = {
      start: Math.round(start * 10) / 10,
      layout: cloneLayout(pick.node),
      presetId: pick.id,
      creative: null,
      focus: null,
      transition: 'morph',
      shape: this.style().shape,
    };
    const all = [...base, seg].sort((a, b) => a.start - b.start);
    this.scenes.set(all);
    this.selectScene(all.indexOf(seg), true);
    this.touch();
  }

  /** Pasa a editar otra escena (y lleva el tiempo a ella). */
  selectScene(i: number, force = false) {
    const sc = this.scenes();
    if (!force && (i === this.editingScene() || i < 0 || i >= sc.length)) return;
    this.syncScene();
    const seg = this.scenes()[i];
    this.editingScene.set(i);
    this.layout.set(seg.layout);
    this.creative.set(seg.creative);
    this.presetId.set(seg.presetId);
    // La forma de las celdas también es de cada escena.
    if (seg.shape !== undefined) this.style.update((st) => ({ ...st, shape: seg.shape }));
    this.version.update((v) => v + 1);
    this.seek(this.sceneSeekAt(i));
  }

  /** Momento en que la escena i ya se ve entera, sin pasarse nunca a la siguiente (escenas más cortas que la transición). */
  private sceneSeekAt(i: number): number {
    const sc = this.scenes();
    const seg = sc[i];
    if (!seg) return 0;
    let t = seg.start + (i > 0 && seg.transition !== 'cut' ? transitionLen(sc, i) : 0) + 0.05;
    if (i < sc.length - 1) t = Math.min(t, sc[i + 1].start - 0.05);
    return Math.max(0, Math.min(this.duration(), t));
  }

  updateScene(i: number, patch: Partial<Pick<SceneSegment, 'start' | 'transition' | 'focus'>>) {
    this.syncScene();
    const sc = [...this.scenes()];
    if (!sc[i]) return;
    sc[i] = { ...sc[i], ...patch };
    if (patch.start !== undefined) {
      // Entre la anterior y la siguiente.
      const lo = i > 0 ? sc[i - 1].start + 0.5 : 0;
      const hi = i < sc.length - 1 ? sc[i + 1].start - 0.5 : MAX_STORY_SECONDS - 0.5;
      sc[i].start = Math.round(Math.max(lo, Math.min(hi, patch.start)) * 10) / 10;
      if (i === 0) sc[0].start = 0;
    }
    this.scenes.set(sc);
    // Se va a donde ya se ve entera (pasada su transición), para que sus barras caigan en sus líneas.
    if (patch.start !== undefined)
      this.seek(this.sceneSeekAt(i));
    this.touch();
  }

  removeScene(i: number) {
    this.syncScene();
    let sc = this.scenes().filter((_, j) => j !== i);
    if (!sc.length) return;
    sc[0] = { ...sc[0], start: 0 };
    const keep = Math.max(0, Math.min(i - 1, sc.length - 1));
    if (sc.length === 1) {
      const only = sc[0];
      this.scenes.set([]);
      this.editingScene.set(0);
      this.layout.set(only.layout);
      this.creative.set(only.creative);
      this.presetId.set(only.presetId);
      // Y la forma de sus celdas (si no, volvía la de la escena quitada).
      if (only.shape !== undefined) this.style.update((st) => ({ ...st, shape: only.shape }));
      this.touch();
      return;
    }
    this.scenes.set(sc);
    this.selectScene(keep, true);
    this.touch();
  }

  /** Si cambia el número de fotos, las escenas que no se editan estrenan un diseño válido. */
  private fixScenes() {
    const sc = this.scenes();
    if (!sc.length) return;
    const n = this.media().length;
    const ids = new Set(this.media().map((m) => m.id));
    const leaves = (l: LayoutNode): number => (l.kind === 'leaf' ? 1 : l.children.reduce((a, c) => a + leaves(c), 0));
    let changed = false;
    const fixed = sc.map((s, j) => {
      if (j === this.editingScene()) return s;
      let r = s;
      if (leaves(s.layout) !== n || (s.creative && !creativeSupports(s.creative.kind, n, this.slides()))) {
        // Cada escena con un diseño distinto de la lista, para que se siga notando el cambio.
        const list = this.presetsOf(n);
        const p = list[Math.min(list.length - 1, j)] ?? list[0];
        r = { ...r, layout: cloneLayout(p.node), presetId: p.id, creative: null };
        changed = true;
      }
      if (r.focus && !ids.has(r.focus)) {
        r = { ...r, focus: null };
        changed = true;
      }
      return r;
    });
    if (changed) this.scenes.set(fixed);
  }

  readonly scene = computed<Scene>(() => {
    this.version();
    return {
      layout: this.layout(),
      creative: this.creative(),
      items: this.media().map((m) => ({
        frame: m.frameOf ? this.frameInfo(m.frameOf) : undefined,
        id: m.id,
        transform: m.transform,
        keyframes: m.keyframes,
        ease: m.ease,
        adjust: m.adjust,
        focus: m.smart === true ? (m.focus ?? null) : null,
        focusAt: this.followFn(m),
      })),
      style: this.style(),
      format: this.format(),
      texts: this.texts().filter((t) => !t.hidden),
      segments: this.scenes().length > 1 ? this.liveScenes() : undefined,
      stickers: this.stickers().flatMap((s): NonNullable<Scene["stickers"]> => {
        if (s.hidden) return [];
        if (s.cell) {
          // Va dentro del collage: aquí solo se prepara su dibujo.
          const art = this.layerArt.get(s.id);
          if (!art || art.key !== this.artKey(s)) this.buildArt(s);
          return [];
        }
        if (s.kind === 'deco' || s.kind === 'holder') {
          const art = this.layerArt.get(s.id);
          if (!art || art.key !== this.artKey(s)) this.buildArt(s);
          if (!art) return [];
          const hd = s.kind === 'holder' ? holderDef(s.decoId!) : undefined;
          const holder = hd ? { path: holePath(hd.hole), vw: hd.w, vh: hd.h, ...hd.hole } : undefined;
          const more = (hd?.holes ?? []).map((h, i) => ({ path: holePath(h), x: h.x, y: h.y, w: h.w, h: h.h, mediaId: s.extra?.[i]?.mediaId, inner: s.extra?.[i]?.inner, empty: !s.extra?.[i]?.clear }));
          return [{ ...s, el: art.canvas as unknown as HTMLImageElement, file: undefined as File | undefined, holder, more, empty: !s.clear }];
        }
        const m = this.registry.get(s.mediaId);
        if (!m) return [];
        if (m.kind === 'video') {
          // Vídeo suelto: se pinta como un marco invisible del tamaño del vídeo (con su forma).
          const vw = 1000;
          const vh = Math.round((1000 * m.height) / Math.max(1, m.width));
          const holder = { path: shapeSvgPath(s.shape, vw, vh), vw, vh, x: 0, y: 0, w: vw, h: vh };
          return [{ ...s, el: this.blankArt(vw, vh), file: undefined, holder, more: [], inner: null, shadow: false }];
        }
        const cut = s.cut && m.cutout && m.cutoutEl;
        // Sin fondo: el recuadro se ajusta a lo recortado (no a la foto entera).
        const auto = cut && !s.crop ? alphaBox(m.cutoutEl as HTMLImageElement) : null;
        if (s.crop || auto || (s.shape && s.shape !== 'rect')) {
          // Recortada o con forma: se pinta un lienzo con ese trozo (también al exportar).
          const base = (cut ? m.cutoutEl : m.el) as HTMLImageElement;
          const c = croppedCanvas(base.src, base, s.crop ?? auto, s.shape, 2000);
          return c ? [{ ...s, el: c as unknown as HTMLImageElement, file: undefined }] : [];
        }
        return [{ ...s, el: (cut ? m.cutoutEl : m.el) as HTMLImageElement, file: cut ? m.cutout! : m.file }];
      }),
    };
  });

  // ---- Quitar fondo y capas de foto ----

  /** Id de la foto que se está recortando, o null. */
  readonly cutting = signal<string | null>(null);
  readonly stickers = signal<Sticker[]>([]);
  /** Mover cada celda por separado (si no, la línea entera de la rejilla). Se recuerda. */
  readonly freeDividers = signal(readFlag('tesela.freeDividers'));
  setFreeDividers(on: boolean) {
    this.freeDividers.set(on);
    try {
      localStorage.setItem('tesela.freeDividers', on ? '1' : '0');
    } catch {
      /* sin almacenamiento */
    }
  }
  readonly selectedStickerId = signal<string | null>(null);
  /** Hueco elegido en un marco con varios huecos (desde el panel o tocándolo en el lienzo). */
  readonly holderSlot = signal(0);
  /** Pide al panel que muestre el campo del texto elegido (al tocarlo otra vez en el lienzo o en Capas). */
  readonly revealText = signal(0);
  readonly selectedSticker = computed(() => this.stickers().find((s) => s.id === this.selectedStickerId()) ?? null);

  // ---- Pegatinas y marcos con hueco ----

  private layerArt = new Map<string, { key: string; canvas: HTMLCanvasElement }>();
  private building = new Set<string>();

  private artKey(s: Sticker) {
    return JSON.stringify([s.kind, s.decoId, s.color ?? null, s.color2 ?? null, s.texts ?? null, !!s.plain, lang()]);
  }

  /** Prepara el dibujo de una pegatina o un marco (en segundo plano) y repinta al acabar. */
  /** Cuando llega una letra (primera visita), los marcos y pegatinas con texto se vuelven a pintar. */
  private fontsWatch = (() => {
    if (typeof document === 'undefined' || !document.fonts) return null;
    const redo = () => {
      // Se rehacen sin quitar los de ahora (así no parpadean mientras tanto).
      forgetDecorCanvases();
      this.layerArt.forEach((a) => (a.key = ''));
      this.version.update((v) => v + 1);
    };
    document.fonts.addEventListener('loadingdone', redo);
    // Al cambiar de idioma, las palabras de los marcos y pegatinas del lienzo también cambian.
    onLangChange(() => redo());
    return redo;
  })();

  private buildArt(s: Sticker) {
    const key = this.artKey(s);
    const tag = s.id + key;
    if (this.building.has(tag)) return;
    this.building.add(tag);
    const o = { color: s.color, color2: s.color2, texts: s.texts, plain: s.plain };
    const p = s.kind === 'deco' ? stickerCanvas(s.decoId!, o) : holderCanvas(s.decoId!, o, false);
    p.then((canvas) => {
      this.layerArt.set(s.id, { key, canvas });
      this.version.update((v) => v + 1);
    })
      .catch(() => undefined)
      .finally(() => this.building.delete(tag));
  }

  private newLayer(kind: 'deco' | 'holder', decoId: string, w: number): Sticker {
    const n = this.slides();
    return {
      // Lo último que se añade queda encima de todo, también de los textos.
      overText: this.texts().some((t) => !t.hidden) || undefined,
      id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      mediaId: '',
      kind,
      decoId,
      x: n > 1 ? 0.5 / n : 0.5,
      y: 0.5,
      w,
      rotation: 0,
      shadow: kind === 'holder',
      cut: false,
    };
  }

  addDeco(decoId: string) {
    const s = this.newLayer('deco', decoId, 300);
    // Un poco al azar para que varias no caigan una encima de otra.
    s.x += (Math.random() - 0.5) * 0.12 / this.slides();
    s.y += (Math.random() - 0.5) * 0.12;
    s.rotation = (Math.random() - 0.5) * 0.3;
    this.stickers.update((l) => [...l, { ...s, z: this.topZ() }]);
    this.selectSticker(s.id);
    this.touch();
  }

  /** Ancho de un marco al ponerlo (y al restablecer su tamaño): uno alto entra entero, con sitio para sus tiradores. */
  holderStartW(decoId: string) {
    const hd = holderDef(decoId);
    const H = baseSize(this.format()).h;
    return Math.round(hd ? Math.min(620, (0.72 * H * hd.w) / hd.h) : 620);
  }

  addHolder(decoId: string) {
    const s = this.newLayer('holder', decoId, this.holderStartW(decoId));
    // Si hay una foto elegida en el collage, se pone dentro.
    const sel = this.selected();
    if (sel && sel.kind === 'image') s.mediaId = sel.id;
    this.stickers.update((l) => [...l, { ...s, z: this.topZ() }]);
    this.selectSticker(s.id);
    this.touch();
  }

  /** Foto dentro de un marco: una del proyecto o una nueva. */
  setHolderMedia(id: string, mediaId: string, slot = 0) {
    const m = this.registry.get(mediaId);
    if (m) this.soundOnIfAlone(m);
    this.keepSlot(id, slot, mediaId);
    if (slot > 0) return this.setSlot(id, slot, { mediaId, inner: null, clear: false });
    this.updateSticker(id, { mediaId, clear: false, inner: null });
  }

  /** Foto y encuadre de un hueco que no es el primero. */
  setSlot(id: string, slot: number, p: { mediaId?: string; inner?: { x: number; y: number; z: number } | null; clear?: boolean }) {
    const s = this.stickers().find((x) => x.id === id);
    if (!s) return;
    const extra = [...(s.extra ?? [])];
    while (extra.length < slot) extra.push({ mediaId: '' });
    extra[slot - 1] = { ...extra[slot - 1], ...p } as { mediaId: string };
    // (Cada hueco guarda si es transparente: tocar uno no cambia los demás.)
    this.updateSticker(id, { extra });
  }

  /** Marco sin foto, con el hueco transparente (se ve lo de debajo). */
  /** Lo que había en un hueco no se pierde: pasa a las capas como foto oculta. */
  private keepSlot(id: string, slot: number, next?: string): string | null {
    const s = this.stickers().find((x) => x.id === id);
    if (!s) return null;
    const cur = slot ? s.extra?.[slot - 1]?.mediaId : s.mediaId;
    if (!cur || cur === next) return null;
    if (this.media().some((m) => m.id === cur)) return null; // es de una celda: sigue en el collage
    if (this.stickers().some((x) => x.kind !== 'holder' && x.kind !== 'deco' && x.mediaId === cur)) return null;
    const h = { ...this.newSticker(cur, false), x: s.x, y: s.y, hidden: true };
    this.stickers.update((l) => [...l, { ...h, z: this.topZ() }]);
    return h.id;
  }

  /** Saca la foto de un hueco: queda como foto suelta y oculta (devuelve su capa). */
  detachSlot(id: string, slot: number): string | null {
    const kept = this.keepSlot(id, slot);
    if (slot > 0) this.setSlot(id, slot, { mediaId: '', inner: null });
    else this.updateSticker(id, { mediaId: '', inner: null });
    return kept;
  }

  /** Mete una foto suelta (de las capas) en el hueco de un marco. */
  photoIntoHolder(photoId: string, holderId: string, slot = 0) {
    const p = this.stickers().find((x) => x.id === photoId);
    if (!p || p.id === holderId) return;
    this.setHolderMedia(holderId, p.mediaId, slot);
    this.stickers.update((l) => l.filter((x) => x.id !== photoId));
    this.touch();
  }

  /** Ocultar o mostrar una capa. */
  setHidden(kind: 'text' | 'sticker', id: string, hidden: boolean) {
    if (kind === 'text') this.updateText(id, { hidden });
    else this.updateSticker(id, { hidden });
    if (hidden) {
      if (this.selectedStickerId() === id) this.selectedStickerId.set(null);
      if (this.selectedTextId() === id) this.selectedTextId.set(null);
    }
  }

  /** Pone una capa justo delante (o detrás) de otra, sean textos o pegatinas. */
  layerNextTo(id: string, targetId: string, inFront: boolean) {
    if (id === targetId) return;
    const ids = this.layerOrder()
      .map((l) => l.id)
      .filter((x) => x !== id);
    const at = ids.indexOf(targetId);
    if (at < 0) return;
    ids.splice(inFront ? at + 1 : at, 0, id);
    this.setLayerOrder(ids);
  }

  /** Coloca una capa en un punto del lienzo (y la muestra). */
  placeLayer(kind: 'text' | 'sticker', id: string, x: number, y: number) {
    if (kind === 'text') this.updateText(id, { x, y, hidden: false });
    else this.updateSticker(id, { x, y, hidden: false });
    if (kind === 'text') this.selectText(id);
    else this.selectSticker(id);
  }

  /** Deja transparente un hueco (solo ese: las fotos de los demás huecos se quedan). */
  setHolderClear(id: string, slot = 0) {
    this.keepSlot(id, slot);
    if (slot > 0) this.setSlot(id, slot, { mediaId: '', inner: null, clear: true });
    else this.updateSticker(id, { mediaId: '', inner: null, clear: true });
  }

  /** Un vídeo con sonido que entra en un marco suena, salvo que ya suene otro. */
  private soundOnIfAlone(m: MediaItem) {
    if (m.kind !== 'video' || !m.hasAudio || m.audioRanges.length) return;
    if (this.videos().some((v) => v.id !== m.id && v.audioRanges.length)) return;
    m.audioRanges = [[0, MAX_STORY_SECONDS]];
  }

  async setHolderFile(id: string, file: File, slot = 0) {
    try {
      const m = await loadMedia(file);
      this.registry.set(m.id, m);
      this.persistFile(m);
      this.soundOnIfAlone(m);
      this.keepSlot(id, slot, m.id);
      if (slot > 0) this.setSlot(id, slot, { mediaId: m.id, inner: null });
      else this.updateSticker(id, { mediaId: m.id, clear: false, inner: null });
    } catch (e) {
      this.notify((e as Error).message);
    }
  }

  /** Recorta a las personas de una foto (se guarda, y se puede deshacer). */
  async ensureCutout(m: MediaItem, point?: { x: number; y: number } | null, lasso?: { x: number; y: number }[] | null): Promise<boolean> {
    // Sin punto se reutiliza el recorte que haya; con punto (o rodeando) se rehace.
    if (point === undefined && !lasso && m.cutout && m.cutoutEl) return true;
    if (m.kind !== 'image') return false;
    this.cutting.set(m.id);
    try {
      track('remove-background');
      const file = await removeBackground(m.file, point ?? null, m.el as HTMLImageElement, lasso ?? null);
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      this.setCutout(m, file, img);
      m.cutPoint = point ?? null;
      return true;
    } catch (e) {
      this.notify(e instanceof NoPersonError ? tr('COMMON.NO_PERSON_WAS_FOUND_IN_THIS') : (e as Error).message);
      return false;
    } finally {
      this.cutting.set(null);
    }
  }

  /** Cada recorte (o retoque de su máscara) es una versión: deshacer vuelve a la anterior. */
  private cutHist = new Map<string, { file: File; img: HTMLImageElement }[]>();
  private setCutout(m: MediaItem, file: File, img: HTMLImageElement) {
    const h = this.cutHist.get(m.id) ?? [];
    if (!h.length && m.cutout && m.cutoutEl) h.push({ file: m.cutout, img: m.cutoutEl as HTMLImageElement });
    h.push({ file, img });
    this.cutHist.set(m.id, h);
    m.cutVer = h.length - 1;
    m.cutout = file;
    m.cutoutEl = img;
    putFile(m.id + '.cut', file).catch(() => this.warnSave());
  }

  /** Prueba de recorte (no se aplica): para verlo antes de pulsar «Listo». */
  async previewCutout(mediaId: string, point: { x: number; y: number } | null, lasso?: { x: number; y: number }[] | null) {
    const m = this.registry.get(mediaId);
    if (!m || m.kind !== 'image') return null;
    this.cutting.set(m.id);
    try {
      // Solo personas: si los detectores no ven a nadie (ni cara ni persona), se dice y no se recorta.
      if (!point && !lasso && (await hasPerson(m.el as HTMLImageElement)) === false) throw new NoPersonError('');
      const file = await removeBackground(m.file, point, m.el as HTMLImageElement, lasso ?? null);
      const img = new Image();
      img.src = URL.createObjectURL(file);
      await img.decode();
      return { file, img, point };
    } catch (e) {
      this.notify(e instanceof NoPersonError ? tr('COMMON.NO_PERSON_WAS_FOUND_IN_THIS') : (e as Error).message);
      return null;
    } finally {
      this.cutting.set(null);
    }
  }

  /** «Listo»: se queda el recorte probado y se usa donde toque. */
  async applyCutout(mediaId: string, cut: { file: File; img: HTMLImageElement; point: { x: number; y: number } | null }, target: 'cell' | 'sticker' | 'top') {
    const m = this.registry.get(mediaId);
    if (!m) return;
    this.setCutout(m, cut.file, cut.img);
    m.cutPoint = cut.point;
    if (target === 'cell') m.bgRemoved = true;
    else if (target === 'sticker') {
      const sel = this.selectedStickerId();
      if (sel) this.updateSticker(sel, { cut: true });
    } else await this.stickerFromCell(mediaId);
    this.touch();
  }

  /** Quitar o devolver el fondo a la foto de una celda. */
  async setBgRemoved(id: string, on: boolean, point?: { x: number; y: number } | null, lasso?: { x: number; y: number }[] | null) {
    const m = this.find(id);
    if (!m) return;
    if (on && !(await this.ensureCutout(m, point, lasso))) return;
    m.bgRemoved = on;
    this.touch();
  }

  /** Recortar tocando un objeto: la foto de una capa o de una celda. */
  async cutAt(mediaId: string, point: { x: number; y: number } | null, lasso?: { x: number; y: number }[] | null): Promise<boolean> {
    const m = this.registry.get(mediaId);
    if (!m || !(await this.ensureCutout(m, point, lasso))) return false;
    const sel = this.selectedStickerId();
    if (sel) this.updateSticker(sel, { cut: true });
    this.touch();
    return true;
  }

  mediaById(id: string) {
    return this.registry.get(id);
  }

  private newSticker(mediaId: string, cut: boolean): Sticker {
    const n = this.slides();
    const m = this.registry.get(mediaId);
    const ar = m ? m.width / m.height : 1;
    return {
      overText: this.texts().some((t) => !t.hidden) || undefined,
      id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      mediaId,
      x: n > 1 ? 0.5 / n : 0.5,
      y: 0.5,
      w: Math.min(720, 600 * Math.min(1.4, ar)),
      rotation: 0,
      shadow: true,
      cut,
    };
  }

  /** Añadir fotos sueltas encima del collage. */
  async addStickerFiles(files: FileList | File[]) {
    for (const f of Array.from(files)) {
      if (!/^(image|video)\//.test(f.type)) continue;
      try {
        const m = await loadMedia(f);
        this.registry.set(m.id, m);
        this.persistFile(m);
        const s = this.newSticker(m.id, false);
        this.stickers.update((l) => [...l, { ...s, z: this.topZ() }]);
        this.selectSticker(s.id);
      } catch (e) {
        this.notify((e as Error).message);
      }
    }
    this.touch();
  }

  /** «Poner encima sin fondo»: copia la foto de una celda como capa, recortada. */
  async stickerFromCell(id: string) {
    const m = this.find(id);
    if (!m || !(await this.ensureCutout(m))) return;
    const s = this.newSticker(m.id, true);
    this.stickers.update((l) => [...l, { ...s, z: this.topZ() }]);
    this.selectSticker(s.id);
    this.touch();
  }

  selectSticker(id: string | null) {
    // Cada marco empieza en su primer hueco.
    if (id !== this.selectedStickerId()) this.holderSlot.set(0);
    this.selectedStickerId.set(id);
    if (id) {
      this.selectedId.set(null);
      this.selectedTextId.set(null);
      this.tab.set('cell');
    }
  }

  updateSticker(id: string, patch: Partial<Sticker>) {
    this.stickers.update((l) => l.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    this.touch();
  }

  async setStickerCut(id: string, on: boolean) {
    const s = this.stickers().find((x) => x.id === id);
    const m = s && this.registry.get(s.mediaId);
    if (!s || !m) return;
    if (on && !(await this.ensureCutout(m))) return;
    this.updateSticker(id, { cut: on });
  }

  removeSticker(id: string) {
    this.stickers.update((l) => l.filter((s) => s.id !== id));
    if (this.selectedStickerId() === id) this.selectedStickerId.set(null);
    this.touch();
  }

  /** Textos y capas sueltas de detrás a delante (las metidas en el collage no cuentan). */
  readonly layerOrder = computed(() => {
    this.version();
    const t = this.texts().map((x, i) => ({ id: x.id, hidden: !!x.hidden, z: x.z ?? 1000 + i }));
    const st = this.stickers()
      .filter((x) => !x.cell)
      .map((x, i) => ({ id: x.id, hidden: !!x.hidden, z: x.z ?? (x.overText ? 2000 : 0) + i }));
    return [...st, ...t].sort((p, q) => p.z - q.z);
  });
  /** Puesto de cada capa (0 = la de más atrás), para apilarlas igual en el lienzo. */
  readonly zRank = computed(() => new Map(this.layerOrder().map((l, i) => [l.id, i])));

  private topZ(): number {
    const o = this.layerOrder();
    return o.length ? o[o.length - 1].z + 1 : 0;
  }

  /** Fija el orden de todas las capas (de detrás a delante). */
  private setLayerOrder(ids: string[]) {
    const rank = new Map(ids.map((id, i) => [id, i]));
    this.texts.update((l) => l.map((t) => (rank.has(t.id) ? { ...t, z: rank.get(t.id)! } : t)));
    this.stickers.update((l) => l.map((x) => (rank.has(x.id) ? { ...x, z: rank.get(x.id)!, overText: undefined } : x)));
    this.touch();
  }

  /** Si una capa (texto, emoji, pegatina, foto suelta, marco) puede ir un puesto adelante (1) o atrás (-1). */
  canLayerGo(id: string, dir: 1 | -1): boolean {
    const vis = this.layerOrder().filter((l) => !l.hidden || l.id === id);
    const k = vis.findIndex((l) => l.id === id);
    return k >= 0 && k + dir >= 0 && k + dir < vis.length;
  }

  /** Sube o baja una capa un solo puesto, pase por encima de lo que pase (textos o pegatinas). */
  moveLayer(id: string, dir: 1 | -1) {
    const order = this.layerOrder();
    const vis = order.filter((l) => !l.hidden || l.id === id);
    const k = vis.findIndex((l) => l.id === id);
    const other = vis[k + dir];
    if (k < 0 || !other) return;
    const ids = order.map((l) => l.id);
    const i = ids.indexOf(id);
    const j = ids.indexOf(other.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.setLayerOrder(ids);
  }

  /** Del todo delante o del todo detrás. */
  layerToEdge(id: string, front: boolean) {
    const ids = this.layerOrder()
      .map((l) => l.id)
      .filter((x) => x !== id);
    this.setLayerOrder(front ? [...ids, id] : [id, ...ids]);
  }

  canStickerGo(id: string, dir: 1 | -1): boolean {
    return this.canLayerGo(id, dir);
  }

  reorderSticker(id: string, dir: 1 | -1) {
    this.moveLayer(id, dir);
  }


  // ---- Encuadre inteligente ----

  /** Mensaje mientras se analizan fotos («Buscando caras… 2/5»), o null. */
  readonly smartBusy = signal<string | null>(null);
  private smartWarm = false;
  private smartChain: Promise<void> = Promise.resolve();

  /** Vídeo que sigue al sujeto: posición en cada instante de la historia. */
  private followFn(m: MediaItem) {
    const f = m.focus as VideoFocus | null | undefined;
    if (m.kind !== 'video' || m.smart !== true || m.follow === false || !f?.track?.length) return null;
    const track = f.track;
    return (t: number) => trackAt(track, m.trimStart + frameAt(m, t, this.duration()).local);
  }

  /** Analiza fotos y vídeos (en cola, uno detrás de otro). */
  analyze(items: MediaItem[], opts: { force?: boolean; recenter?: boolean } = {}) {
    // Se analiza siempre en segundo plano; solo se aplica a las que tienen el encuadre activado.
    const list = items.filter((m) => !m.frameOf && (opts.force || m.focus === undefined));
    if (!list.length) return this.smartChain;
    this.smartChain = this.smartChain.then(async () => {
      let found = { face: 0, object: 0, salient: 0 };
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        // La primera vez se descarga el detector (unos MB): se dice, para que no parezca colgado.
        if (i > 0) this.smartWarm = true;
        this.smartBusy.set(this.smartWarm ? `${i + 1}/${list.length}` : 'first');
        try {
          const f =
            m.kind === 'video'
              ? await findFocusVideo(m.url, m.trimStart, m.trimEnd || m.duration)
              : await findFocus(m.el as HTMLImageElement);
          m.focus = f;
          if (f) found = { ...found, [f.kind]: found[f.kind] + 1 };
          if (opts.recenter) m.transform = { ...m.transform, x: 0, y: 0 };
          // Lo que calcula el análisis no es un paso del usuario: no debe gastar un «deshacer».
          if (!opts.force && !this.pendingCommit() && this.committed !== null && this.media().includes(m)) this.committed = this.snapshot();
        } catch {
          m.focus = null;
        }
        this.version.update((v) => v + 1);
      }
      this.smartBusy.set(null);
      this.smartWarm = true;
      // Con el encuadre ya listo, en un rato libre se bajan también los modelos de quitar el fondo.
      const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000));
      idle(() => prefetchCutoutModels());
      this.saveSoon();
      if (opts.force) {
        const parts: string[] = [];
        if (found.face) parts.push(tr('STORE.WITH_FACES', { p1: String(found.face) }));
        if (found.object) parts.push(tr('STORE.WITH_OBJECTS', { p1: String(found.object) }));
        if (found.salient) parts.push(tr('STORE.BY_WHAT_STANDS_OUT', { p1: String(found.salient) }));
        this.notify(() => tr('STORE.SMART_FRAMING', { p1: parts.join(', ') || tr('STORE.NOTHING_TO_FRAME') }));
      }
    });
    return this.smartChain;
  }

  /** Botón «Encuadre inteligente»: vuelve a buscar en todas y las recoloca. */
  reframeAll() {
    for (const m of this.media()) {
      if (m.frameOf) continue;
      m.smart = true;
      m.transform = { ...m.transform, x: 0, y: 0 };
    }
    this.touch();
    this.analyze(this.media()).then(() => {
      const c = { face: 0, object: 0, salient: 0 };
      for (const m of this.media()) if (m.focus) c[m.focus.kind]++;
      const parts: string[] = [];
      if (c.face) parts.push(tr('STORE.WITH_FACES', { p1: String(c.face) }));
      if (c.object) parts.push(tr('STORE.WITH_OBJECTS', { p1: String(c.object) }));
      if (c.salient) parts.push(tr('STORE.BY_WHAT_STANDS_OUT', { p1: String(c.salient) }));
      this.notify(() => tr('STORE.SMART_FRAMING', { p1: parts.join(', ') || tr('STORE.NOTHING_TO_FRAME') }));
      this.touch();
    });
  }

  setSmart(id: string, on: boolean) {
    const m = this.find(id);
    if (!m) return;
    m.smart = on;
    if (on) m.transform = { ...m.transform, x: 0, y: 0 };
    if (on && m.focus === undefined) this.analyze([m]).then(() => this.touch());
    this.touch();
  }

  setFollow(id: string, on: boolean) {
    const m = this.find(id);
    if (!m) return;
    m.follow = on;
    this.touch();
  }

  /** Seguir a un sujeto concreto (elegido en un fotograma del vídeo). */
  async followSubject(id: string, s: Subject | null, atSourceTime: number) {
    const m = this.find(id);
    if (!m || m.kind !== 'video') return;
    m.smart = true;
    m.follow = true;
    this.smartBusy.set('…');
    const c = s ? { x: s.box.x + s.box.w / 2, y: s.kind === 'face' ? s.box.y + s.box.h * 0.42 : s.box.y + s.box.h / 2 } : null;
    try {
      m.focus = await findFocusVideo(
        m.url,
        m.trimStart,
        m.trimEnd || m.duration,
        (p) => this.smartBusy.set(`${Math.round(p * 100)}%`),
        s && c ? { t: atSourceTime, kind: s.kind, label: s.label, x: c.x, y: c.y } : undefined,
      );
      // El aviso nombra lo elegido («Centrado en: persona»), también cuando era una cara.
      if (s && m.focus && m.focus.kind === 'object' && !m.focus.label) m.focus = { ...m.focus, label: s.kind === 'face' ? 'face' : s.label };
      m.transform = { ...m.transform, x: 0, y: 0 };
    } finally {
      this.smartBusy.set(null);
    }
    this.touch();
  }

  // ---- Textos y emojis ----

  readonly texts = signal<TextItem[]>([]);
  readonly selectedTextId = signal<string | null>(null);
  readonly selectedText = computed(() => this.texts().find((t) => t.id === this.selectedTextId()) ?? null);

  /** Centro de la diapositiva que se ve (en un carrusel, la primera). */
  private newTextPos() {
    const n = this.slides();
    return { x: n > 1 ? 0.5 / n : 0.5, y: 0.5 };
  }

  addText(text = tr('STORE.YOUR_TEXT')) {
    const t: TextItem = {
      id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
      text,
      ...this.newTextPos(),
      size: 96,
      rotation: 0,
      font: 'sans',
      color: '#ffffff',
      style: 'shadow',
      boxColor: '#000000',
      align: 'center',
    };
    this.texts.update((l) => [...l, { ...t, z: this.topZ() }]);
    this.selectText(t.id);
    this.ensureFonts();
    this.touch();
    return t;
  }

  addEmoji(e: string) {
    const t = this.addText(e);
    this.updateText(t.id, { size: 180, style: 'plain' });
  }

  selectText(id: string | null) {
    this.selectedTextId.set(id);
    if (id) {
      this.selectedId.set(null);
      this.selectedStickerId.set(null);
      this.tab.set('text');
    }
  }

  updateText(id: string, patch: Partial<TextItem>) {
    this.texts.update((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    if (patch.font || patch.text) this.ensureFonts();
    this.touch();
  }

  removeText(id: string) {
    this.texts.update((l) => l.filter((t) => t.id !== id));
    if (this.selectedTextId() === id) this.selectedTextId.set(null);
    this.touch();
  }

  duplicateText(id: string) {
    const src = this.texts().find((t) => t.id === id);
    if (!src) return;
    const t = { ...src, id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, x: src.x + 0.03, y: src.y + 0.03 };
    this.texts.update((l) => [...l, { ...t, z: this.topZ() }]);
    this.selectText(t.id);
    this.touch();
  }

  canTextGo(id: string, dir: 1 | -1): boolean {
    return this.canLayerGo(id, dir);
  }

  reorderText(id: string, dir: 1 | -1) {
    this.moveLayer(id, dir);
  }

  /** Del todo delante (front) o del todo detrás. */
  textToEdge(id: string, front: boolean) {
    this.layerToEdge(id, front);
  }

  stickerToEdge(id: string, front: boolean) {
    this.layerToEdge(id, front);
  }


  duplicateSticker(id: string) {
    const src = this.stickers().find((s) => s.id === id);
    if (!src) return;
    const s = { ...src, id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, x: src.x + 0.03, y: src.y + 0.03 };
    this.stickers.update((l) => [...l, { ...s, z: this.topZ() }]);
    this.selectSticker(s.id);
    this.touch();
  }

  /** Peticiones del menú contextual para abrir ventanas de los paneles (recortar, quitar fondo). */
  readonly openRequest = signal<{ what: 'crop' | 'cut'; id: string; n: number } | null>(null);
  request(what: 'crop' | 'cut', id: string) {
    this.openRequest.set({ what, id, n: Date.now() });
  }

  /** Carga las fuentes que usan los textos (el lienzo no las pide solo) y repinta. */
  async ensureFonts() {
    if (typeof document === 'undefined' || !document.fonts) return;
    const used = new Set(this.texts().map((t) => t.font));
    await Promise.all(
      TEXT_FONTS.filter((f) => used.has(f.id)).map((f) =>
        document.fonts.load(textFontCss({ font: f.id }, 40), 'AaÁñ').catch(() => undefined),
      ),
    );
    this.version.update((v) => v + 1);
  }

  // ---- Ajustes de color ----

  setAdjust(id: string, patch: Partial<Adjust>) {
    const m = this.media().find((x) => x.id === id);
    if (!m) return;
    m.adjust = { ...(m.adjust ?? NO_ADJUST), ...patch };
    this.touch();
  }

  touch() {
    this.fixScenes();
    this.version.update((v) => v + 1);
    this.scheduleCommit();
  }

  // -------------------------------------------------------------------------
  // Deshacer / rehacer
  // Se guarda una foto del estado cuando los cambios se calman (400 ms), así un
  // arrastre o un pellizco entero cuenta como un solo paso.
  // -------------------------------------------------------------------------

  private registry = new Map<string, MediaItem>();
  /** Deshacer/rehacer de las otras historias del proyecto (por posición). */
  private storyHistory = new Map<number, { undo: string[]; redo: string[] }>();
  readonly undoStack = signal<string[]>([]);
  readonly redoStack = signal<string[]>([]);
  readonly canUndo = computed(() => this.undoStack().length > 0 || this.pendingCommit() || this.projectUndo().length > 0);
  /**
   * Pasos de todo el proyecto (repartir, añadir historias, mover o borrar una): una pila aparte.
   * Cada paso recuerda cuántos pasos de deshacer tenía cada historia justo después; mientras la
   * historia abierta no tenga más que esos, deshacer toca el paso de proyecto.
   * `run` deshace (o rehace) el paso y devuelve su contrario; si no devuelve nada, el contrario es una foto del proyecto.
   */
  private readonly projectUndo = signal<ProjectStep[]>([]);
  private readonly projectRedo = signal<ProjectStep[]>([]);
  readonly canRedo = computed(() => this.redoStack().length > 0 || this.projectRedo().length > 0);
  private readonly pendingCommit = signal(false);
  private committed: string | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  private restoring = false;

  /** Huella del proyecto entero (todas las historias y el formato): cambia con cualquier edición. */
  projectKey(): string {
    return JSON.stringify([this.format(), this.current(), this.stories().length, this.snapshot()]);
  }

  private snapshot(): string {
    // Con escenas, el diseño de arriba es el de la primera: así cambiar de escena no cuenta como un cambio.
    const first = this.scenes().length > 1 ? this.liveScenes()[0] : null;
    return JSON.stringify({
      layout: first ? first.layout : this.layout(),
      presetId: first ? first.presetId : this.presetId(),
      creative: first ? (first.creative ?? null) : this.creative(),
      style: first && first.shape !== undefined ? { ...this.style(), shape: first.shape } : this.style(),
      story: this.story(),
      fmt: this.format(),
      media: this.media().map((m) => ({
        id: m.id,
        transform: m.transform,
        trimStart: m.trimStart,
        trimEnd: m.trimEnd,
        volume: m.volume,
        audioRanges: m.audioRanges,
        keyframes: m.keyframes,
        ease: m.ease,
        fill: m.fill,
        offset: m.offset,
        holds: m.holds,
        adjust: m.adjust,
        focus: m.focus,
        smart: m.smart,
        follow: m.follow,
        bgRemoved: !!m.bgRemoved,
        cutVer: m.cutVer,
        cutPoint: m.cutPoint,
      })),
      texts: this.texts(),
      scenes: this.liveScenes(),
      stickers: this.stickers(),
      parked: this.parked(),
    });
  }

  private scheduleCommit() {
    if (this.restoring) return;
    // Sin fotos no hay proyecto que deshacer (p. ej. elegir «Post» en la portada): la base se toma al cargar.
    if (!this.media().length) {
      this.committed = null;
      return;
    }
    if (this.committed === null) {
      // Primer estado tras cargar: es la base, no un paso.
      this.committed = this.snapshot();
      this.saveSoon();
      return;
    }
    this.pendingCommit.set(true);
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = setTimeout(() => this.flushCommit(), 400);
  }

  /** Mientras se arrastra (una barra…), los cambios no se apuntan: al soltar, todo el gesto es un solo paso. */
  private holding = false;
  holdHistory(on: boolean) {
    this.holding = on;
    if (!on && this.pendingCommit()) this.scheduleCommit();
  }

  private flushCommit() {
    if (this.holding) {
      // Se espera a que se suelte (pausas largas a mitad del arrastre no cuentan como paso).
      if (this.commitTimer) clearTimeout(this.commitTimer);
      this.commitTimer = setTimeout(() => this.flushCommit(), 400);
      return;
    }
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = null;
    this.pendingCommit.set(false);
    const now = this.snapshot();
    const baseEmpty = this.committed !== null && !(JSON.parse(this.committed).media ?? []).length;
    if (this.committed !== null && now !== this.committed && !baseEmpty) {
      this.undoStack.update((u) => [...u.slice(-99), this.committed!]);
      this.projectRedo.set([]);
      this.redoStack.set([]);
    }
    this.committed = now;
    this.saveSoon();
  }

  // -------------------------------------------------------------------------
  // Guardado automático en el navegador
  // -------------------------------------------------------------------------

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private saveWarned = false;

  private persistFile(m: MediaItem) {
    askPersistentStorage();
    putFile(m.id, m.file).catch(() => this.warnSave());
  }

  private warnSave() {
    if (this.saveWarned) return;
    this.saveWarned = true;
    this.notify(() => tr('STORE.COULD_NOT_SAVE_IN_THE_BROWSER'));
  }

  // --- Proyectos (historial de «Recientes») ---

  /** Proyecto abierto (null hasta que se guarda por primera vez). */
  readonly projectId = signal<string | null>(null);
  readonly projects = signal<ProjectSummary[]>([]);
  readonly storage = signal<{ used: number; quota: number } | null>(null);

  async refreshProjects() {
    try {
      this.projects.set(await listProjects());
      this.storage.set(await storageUse());
    } catch {
      /* sin IndexedDB */
    }
  }

  /** Miniatura de la historia abierta, para la lista de recientes. */
  private makeThumb(): string {
    try {
      const B = this.base();
      const h = 240;
      const w = Math.round(Math.min(480, (h * B.w) / B.h));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = Math.round((w * B.h) / B.w);
      const ctx = c.getContext('2d', { alpha: false })!;
      const map = new Map<string, Drawable | null>();
      for (const m of this.renderMedia()) map.set(m.id, previewDrawable(m.id, sourceEl(m)));
      renderScene(ctx, c.width, c.height, this.scene(), map, false, this.now());
      return c.toDataURL('image/jpeg', 0.72);
    } catch {
      return '';
    }
  }

  /** Fotos de las capas de todas las historias. */
  private allStickerMediaIds(): string[] {
    const out = new Set([...this.stickers().flatMap((s) => [s.mediaId, ...(s.extra ?? []).map((e) => e.mediaId)]), ...this.parked().map((p) => p.id)].filter(Boolean));
    this.stories().forEach((js, i) => {
      if (i === this.current()) return;
      try {
        const st = JSON.parse(js);
        for (const s of (st.stickers ?? []) as Sticker[]) for (const id of [s.mediaId, ...(s.extra ?? []).map((e) => e.mediaId)]) if (id) out.add(id);
        for (const p of (st.parked ?? []) as { id: string }[]) out.add(p.id);
      } catch {
        /* nada */
      }
    });
    return [...out];
  }

  private async persist() {
    if (!this.media().length) return;
    let id = this.projectId();
    const now = Date.now();
    if (!id) {
      id = `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      this.projectId.set(id);
    }
    // Archivos: los de las celdas, los de las capas y las versiones sin fondo.
    const base = new Set([...this.allIds(), ...this.allStickerMediaIds()].filter((i) => !i.startsWith('frame:')));
    const ids = [...base, ...[...base].filter((i) => this.registry.get(i)?.cutout).map((i) => i + '.cut')];
    const bytes = ids.reduce((a, i) => a + (this.registry.get(i)?.file.size ?? 0), 0);
    await saveProject({
      id,
      name: '',
      createdAt: now,
      updatedAt: now,
      json: this.projectJson(),
      ids,
      thumb: this.makeThumb(),
      kind: this.format().kind,
      units: Math.max(1, this.stories().length),
      files: ids.length,
      bytes,
    });
  }

  /** Guarda ya (por ejemplo, antes de recargar la página). */
  async saveNow() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (!this.media().length) return;
    await this.persist().catch(() => undefined);
  }

  /** Todo el proyecto (todas las historias) para guardarlo en el navegador. */
  private projectJson(): string {
    this.syncCurrent();
    return JSON.stringify({ v: 2, current: this.current(), stories: this.stories(), format: this.format() });
  }

  /** Al cerrar o recargar la página: se guarda ya lo pendiente (sin esperar al temporizador). */
  private readonly flushOnLeave = (() => {
    if (typeof window === 'undefined') return null;
    const go = () => {
      if (!this.media().length) return;
      this.flushCommit();
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      // Copia al momento (síncrona): la base de datos puede no terminar de guardar si la página se cierra ya.
      try {
        const id = this.projectId();
        if (id) localStorage.setItem('tesela.leave', JSON.stringify({ id, at: Date.now(), json: this.projectJson() }));
      } catch {
        /* sin espacio o sin almacenamiento */
      }
      this.persist().catch(() => undefined);
    };
    window.addEventListener('pagehide', go);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && go());
    return go;
  })();

  private saveSoon() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      if (!this.media().length) return;
      this.persist().catch(() => this.warnSave());
    }, 600);
  }

  /** Al abrir la página: vuelve al proyecto que estaba abierto (si lo había). */
  async restoreSession() {
    try {
      const id = await currentProjectId();
      if (id && !this.media().length) await this.openProject(id, true);
    } catch {
      /* sin IndexedDB (modo privado, etc.) */
    }
    this.refreshProjects();
  }

  /** Abre un proyecto de «Recientes». */
  async openProject(id: string, restoring = false) {
    if (this.projectId() === id && this.media().length) return;
    if (this.media().length) await this.closeProject();
    this.loading.set(true);
    try {
      const saved = await loadProject(id);
      if (!saved) return;
      let json = saved.project.json;
      // Si al cerrar no dio tiempo a guardar lo último, vale la copia rápida (si es más nueva).
      try {
        const leave = JSON.parse(localStorage.getItem('tesela.leave') ?? 'null');
        if (leave?.id === id && leave.at > saved.project.updatedAt && typeof leave.json === 'string') json = leave.json;
        localStorage.removeItem('tesela.leave');
      } catch {
        /* nada */
      }
      const parsed = JSON.parse(json);
      // v2: proyecto con varias historias; antes: una sola historia.
      const stories: string[] = parsed.v === 2 ? parsed.stories : [json];
      const cur = parsed.v === 2 ? Math.min(parsed.current ?? 0, stories.length - 1) : 0;
      const ids: string[] = stories.flatMap((s) => {
        const p = JSON.parse(s);
        // También las fotos ocultas (el ojo) y las de los otros huecos de un marco: si no, se perdían al reabrir.
        return [
          ...(p.media as { id: string }[]).map((m) => m.id),
          ...((p.stickers ?? []) as Sticker[]).flatMap((x) => [x.mediaId, ...(x.extra ?? []).map((e) => e.mediaId)]),
          ...((p.parked ?? []) as { id: string }[]).map((x) => x.id),
        ].filter((x): x is string => !!x);
      });
      const failed: string[] = [];
      for (const id of ids) {
        const f = saved.files.find((x) => x.id === id);
        if (!f) continue;
        // Un vídeo puede tardar en abrir (o fallar a la primera si el navegador está ocupado): un reintento.
        for (let attempt = 0; attempt < 2 && !this.registry.has(id); attempt++) {
          try {
            this.registry.set(id, await loadMedia(f.file, id));
          } catch {
            if (attempt) failed.push(f.file.name || id);
            else await new Promise((r) => setTimeout(r, 400));
          }
        }
      }
      if (failed.length) {
        track('reopen-file-failed');
        this.notify(() =>
          failed.length === 1
            ? tr('STORE.COULDN_T_OPEN_IN_THIS_BROWSER', { p1: failed[0] })
            : tr('STORE.COULDN_T_OPEN_FILES_IN_THIS', { p1: failed.length }),
        );
      }
      if (!this.registry.size) return;
      // Versiones sin fondo guardadas.
      for (const m of this.registry.values()) {
        const cut = saved.files.find((x) => x.id === m.id + '.cut');
        if (cut) {
          const img = new Image();
          img.src = URL.createObjectURL(cut.file);
          await img.decode().catch(() => undefined);
          m.cutout = cut.file;
          m.cutoutEl = img;
        }
      }
      this.format.set(normalizeFormat(parsed.v === 2 && parsed.format ? parsed.format : { kind: 'story' }));
      this.projectId.set(id);
      this.stories.set(stories);
      this.current.set(cur);
      this.restore(stories[cur]);
      this.undoStack.set([]);
      this.storyHistory.clear();
      this.redoStack.set([]);
      this.projectUndo.set([]);
      this.projectRedo.set([]);
      this.committed = this.snapshot();
      setCurrentProject(id).catch(() => undefined);
      // Proyectos de antes del encuadre inteligente: se analizan ahora (en segundo plano).
      this.analyze([...this.registry.values()]);
      if (restoring) {
        const post = this.isPost();
        this.notify(() =>
          stories.length > 1
            ? post ? tr('STORE.YOUR_POSTS_HAVE_BEEN_RESTORED', { p1: stories.length }) : tr('STORE.YOUR_STORIES_HAVE_BEEN_RESTORED', { p1: stories.length })
            : post ? tr('STORE.YOUR_LAST_POST_HAS_BEEN_RESTORED') : tr('STORE.YOUR_LAST_STORY_HAS_BEEN_RESTORED'),
        );
      }
    } catch {
      /* sin IndexedDB (modo privado, etc.) */
    } finally {
      this.loading.set(false);
    }
  }

  /** Vuelve a la portada: el proyecto queda guardado en «Recientes». */
  async closeProject() {
    await this.saveNow();
    this.resetEditor();
    await setCurrentProject(null).catch(() => undefined);
    await collectFiles().catch(() => undefined);
    await this.refreshProjects();
  }

  async renameProject(id: string, name: string) {
    await renameProject(id, name).catch(() => undefined);
    await this.refreshProjects();
  }

  async deleteProject(id: string) {
    if (this.projectId() === id) this.resetEditor();
    await deleteProject(id).catch(() => undefined);
    await this.refreshProjects();
  }

  /** Cuántos pasos de deshacer (o rehacer) tiene cada historia ahora mismo. */
  private depths(kind: 'undo' | 'redo'): number[] {
    return this.stories().map((_, i) =>
      i === this.current() ? (kind === 'undo' ? this.undoStack() : this.redoStack()).length : (this.storyHistory.get(i)?.[kind].length ?? 0),
    );
  }

  /** El paso de proyecto que toca deshacer ahora (si la historia abierta no tiene cambios más nuevos). */
  private projectTurn(kind: 'undo' | 'redo'): ProjectStep | null {
    const l = kind === 'undo' ? this.projectUndo() : this.projectRedo();
    const top = l[l.length - 1];
    if (!top) return null;
    const own = (kind === 'undo' ? this.undoStack() : this.redoStack()).length;
    return own <= (top.depth[this.current()] ?? 0) ? top : null;
  }

  /** Hace (o deshace) un paso de proyecto y apila su contrario en la otra pila. */
  private runProjectStep(step: ProjectStep, to: 'undo' | 'redo') {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = null;
    this.pendingCommit.set(false);
    const snap = this.projectBack();
    // Al volver a ponerlo en la pila de deshacer, se sigue sin perder lo que se añada después.
    const inverse = step.run() ?? (to === 'undo' ? this.keepLater(snap) : snap);
    const next: ProjectStep = { run: inverse, depth: this.depths(to) };
    (to === 'undo' ? this.projectUndo : this.projectRedo).update((l) => [...l, next]);
  }

  /** Apila un paso de proyecto recién hecho (y olvida lo que se podía rehacer). */
  private pushProjectStep(back: () => (() => void) | void, text?: string) {
    const step: ProjectStep = { run: back, depth: this.depths('undo') };
    this.projectUndo.update((l) => [...l.slice(-49), step]);
    this.projectRedo.set([]);
    this.redoStack.set([]);
    this.storyHistory.forEach((h) => (h.redo = []));
    if (text)
      this.notify(text, {
        get label() {
          return tr('COMMON.UNDO');
        },
        undo: true,
        icon: 'bi bi-arrow-counterclockwise',
        // El «Deshacer» del aviso es el mismo que el de arriba (así luego se puede rehacer).
        run: () => {
          if (this.projectTurn('undo') === step) this.undo();
        },
        alive: () => this.projectTurn('undo') === step,
      });
  }

  undo() {
    this.flushCommit();
    // Lo último fue un cambio de todo el proyecto (repartir, añadir historias…): se deshace eso entero.
    const pu = this.projectTurn('undo');
    if (pu) {
      this.projectUndo.update((l) => l.slice(0, -1));
      this.runProjectStep(pu, 'redo');
      return;
    }
    // Pasos que no cambian nada (p. ej. un deslizador que ya estaba en su tope) no gastan una pulsación.
    let u = this.undoStack();
    while (u.length && u[u.length - 1] === this.committed) u = u.slice(0, -1);
    this.undoStack.set(u);
    if (!u.length) {
      const again = this.projectTurn('undo');
      if (again) this.undo();
      return;
    }
    const prev = u[u.length - 1];
    this.undoStack.set(u.slice(0, -1));
    this.redoStack.update((r) => [...r, this.committed ?? this.snapshot()]);
    this.restore(prev);
  }

  redo() {
    this.flushCommit();
    const pr = this.projectTurn('redo');
    if (pr) {
      this.projectRedo.update((l) => l.slice(0, -1));
      this.runProjectStep(pr, 'undo');
      return;
    }
    let r = this.redoStack();
    while (r.length && r[r.length - 1] === this.committed) r = r.slice(0, -1);
    this.redoStack.set(r);
    if (!r.length) {
      if (this.projectTurn('redo')) this.redo();
      return;
    }
    const next = r[r.length - 1];
    this.redoStack.set(r.slice(0, -1));
    this.undoStack.update((u) => [...u, this.committed ?? this.snapshot()]);
    this.restore(next);
  }

  private restore(json: string) {
    const s = JSON.parse(json);
    this.restoring = true;
    this.pause();
    // Los marcos metidos en el collage no son archivos: su celda se crea a partir de la capa.
    for (const x of (s.stickers ?? []) as Sticker[]) if (x.cell && x.kind === 'holder') this.frameProxy(x);
    const items: MediaItem[] = [];
    for (const m of s.media) {
      const item = this.registry.get(m.id);
      if (!item) continue;
      item.transform = { ...m.transform };
      item.trimStart = m.trimStart;
      item.trimEnd = m.trimEnd;
      item.volume = m.volume;
      item.audioRanges = m.audioRanges.map((r: [number, number]) => [...r] as [number, number]);
      item.keyframes = (m.keyframes ?? []).map((k: { t: number; transform: CellTransform }) => ({ t: k.t, transform: { ...k.transform } }));
      item.ease = m.ease ?? 'smooth';
      item.fill = m.fill ?? 'freeze';
      item.offset = m.offset ?? 0;
      item.holds = (m.holds ?? []).map((h: [number, number]) => [...h] as [number, number]);
      item.adjust = m.adjust ? { ...m.adjust } : undefined;
      // El encuadre se calcula después de cargar: solo se pisa si la foto guardada lo trae.
      if (m.focus !== undefined) item.focus = m.focus;
      if (m.smart !== undefined) item.smart = m.smart;
      if (m.follow !== undefined) item.follow = m.follow;
      // La versión del recorte de ese momento (si se retocó la máscara después).
      const cv = this.cutHist.get(m.id)?.[m.cutVer ?? -1];
      if (cv && item.cutVer !== m.cutVer) {
        item.cutout = cv.file;
        item.cutoutEl = cv.img;
        item.cutVer = m.cutVer;
        putFile(m.id + '.cut', cv.file).catch(() => undefined);
      }
      if (m.bgRemoved !== undefined) item.bgRemoved = m.bgRemoved && !!item.cutout;
      if (m.cutPoint !== undefined && item.cutPoint === undefined) item.cutPoint = m.cutPoint;
      items.push(item);
    }
    this.media.set(items);
    // El número de diapositivas también vuelve atrás con deshacer.
    if (s.fmt && JSON.stringify(s.fmt) !== JSON.stringify(this.format())) this.format.set(normalizeFormat({ ...this.format(), ...s.fmt }));
    else if (typeof s.slides === 'number' && s.slides !== this.format().slides) this.format.set(normalizeFormat({ ...this.format(), slides: s.slides }));
    this.layout.set(s.layout);
    this.presetId.set(s.presetId);
    this.creative.set(s.creative ?? null);
    this.style.set(s.style);
    this.story.set(s.story);
    this.texts.set((s.texts ?? []).map((t: TextItem) => ({ ...t })));
    this.parked.set((s.parked ?? []).filter((p: { id: string }) => this.registry.has(p.id)));
    this.stickers.set(
      (s.stickers ?? [])
        .filter((x: Sticker) => (x.kind === 'deco' || x.kind === 'holder' ? true : this.registry.has(x.mediaId)))
        .map((x: Sticker) => ({ ...x, mediaId: x.mediaId && !this.registry.has(x.mediaId) ? '' : x.mediaId })),
    );
    if (!this.stickers().some((x) => x.id === this.selectedStickerId())) this.selectedStickerId.set(null);
    // Escenas: se sigue en la que se estaba editando (si aún existe), para ver lo que se deshace.
    const scenes: SceneSegment[] = (s.scenes ?? []).length > 1 ? s.scenes : [];
    this.scenes.set(scenes);
    const at = scenes.length ? Math.min(this.editingScene(), scenes.length - 1) : 0;
    this.editingScene.set(at);
    if (scenes.length) {
      this.layout.set(scenes[at].layout);
      this.creative.set(scenes[at].creative ?? null);
      this.presetId.set(scenes[at].presetId);
      const sh = scenes[at].shape;
      if (sh !== undefined) this.style.update((st) => ({ ...st, shape: sh }));
    }
    if (!this.texts().some((t) => t.id === this.selectedTextId())) this.selectedTextId.set(null);
    if (this.texts().length) this.ensureFonts();
    if (!items.some((m) => m.id === this.selectedId())) {
      this.selectedId.set(null);
      // Con una capa suelta o un texto aún elegidos, el panel sigue en «Selección».
      if (this.tab() === 'cell' && !this.selectedStickerId() && !this.selectedTextId()) this.tab.set('layouts');
    }
    this.version.update((v) => v + 1);
    // La base es la foto real tras restaurar (puede diferir del texto guardado en detalles),
    // así un cambio automático posterior no se toma por una acción nueva que borre el «rehacer».
    this.committed = this.snapshot();
    this.restoring = false;
    this.seek(Math.min(this.clock, this.duration()));
  }

  /** Aviso breve. Con `action`, el aviso muestra un botón y no se cierra solo. */
  private readonly errorWatch = watchErrors((text, action) => {
    track('error');
    this.notify(text, action);
  });
  private readonly clicks = startTracking();

  notify(text: string | (() => string), action?: NoticeAction) {
    this.messages.update((m) => [...m, { text, action }]);
  }

  // -------------------------------------------------------------------------
  // Medios
  // -------------------------------------------------------------------------

  async addFiles(files: FileList | File[]) {
    const list = Array.from(files).filter(isSupportedFile);
    const total = this.allIds().length;
    const room = MAX_TOTAL - total;
    if (list.length > room) this.notify(() => tr('STORE.MAXIMUM_FILES_IN_TOTAL_WERE_ADDED', { p1: MAX_TOTAL, p2: Math.max(0, room) }));
    const take = list.slice(0, Math.max(0, room));
    if (!take.length) return;
    if (!total) track(this.format().kind === 'post' ? 'project-new-post' : 'project-new-story');
    if (take.some((f) => f.type.startsWith('video/'))) track('add-video');
    this.loading.set(true);
    const added: MediaItem[] = [];
    for (const f of take) {
      try {
        const item = await loadMedia(f);
        this.registry.set(item.id, item);
        this.persistFile(item);
        added.push(item);
      } catch (e) {
        this.notify((e as Error).message);
      }
    }
    this.loading.set(false);
    if (!added.length) return;
    this.pause();
    const roomHere = this.maxMedia() - this.media().length;
    if (added.length <= roomHere) {
      this.media.update((m) => [...m, ...added]);
      this.ensureDefaultAudio();
      this.relayout();
      this.analyze(added);
      return;
    }
    // No caben en esta historia: se reparten en historias nuevas y se abre el organizador.
    const fresh = this.media().length === 0;
    this.syncCurrent();
    const chunks: MediaItem[][] = [];
    for (let i = 0; i < added.length; i += DEFAULT_PER_STORY) chunks.push(added.slice(i, i + DEFAULT_PER_STORY));
    const base = { style: this.style(), story: this.story() };
    const jsons = chunks.map((c) => this.storyJson(c, base));
    if (fresh) {
      this.stories.set(jsons);
      this.current.set(0);
      this.restore(jsons[0]);
    } else {
      this.flushCommit();
      const n = this.stories().length;
      this.stories.update((s) => [...s, ...jsons]);
      this.touch();
      // Deshacer quita solo las historias nuevas: lo que se cambie después en las otras se queda.
      const post = this.isPost();
      this.pushProjectStep(
        this.dropStories(n),
        jsons.length > 1
          ? post ? tr('STORE.ADDED_IN_NEW_POSTS', { p1: jsons.length }) : tr('STORE.ADDED_IN_NEW_STORIES', { p1: jsons.length })
          : post ? tr('STORE.ADDED_IN_A_NEW_POST') : tr('STORE.ADDED_IN_A_NEW_STORY'),
      );
    }
    this.organizerOpen.set(true);
    this.analyze(added);
  }

  // -------------------------------------------------------------------------
  // Varias historias en un mismo proyecto
  // Cada historia se guarda como una "foto" de su estado (el mismo formato que deshacer);
  // la historia que se edita está en las señales de siempre.
  // -------------------------------------------------------------------------

  readonly stories = signal<string[]>([]);
  readonly current = signal(0);
  readonly organizerOpen = signal(false);
  readonly organizerPreselect = signal<string | null>(null);

  openOrganizer(preselect: string | null = null) {
    this.pause();
    this.organizerPreselect.set(preselect);
    this.organizerOpen.set(true);
  }

  /** Datos para la tira de historias (miniatura y número de fotos). */
  readonly storyList = computed(() => {
    this.version();
    const cur = this.current();
    const list = this.stories().length ? this.stories() : [''];
    return list.map((json, i) => {
      const ids = i === cur ? this.media().map((m) => m.id) : (JSON.parse(json).media as { id: string }[]).map((m) => m.id);
      return { index: i, count: ids.length, thumb: this.registry.get(ids[0])?.thumb ?? '' };
    });
  });

  /** Una función que devuelve todo el proyecto (historias y deshacer) a como está ahora. */
  private projectBack(): () => void {
    this.syncCurrent();
    const before = { stories: this.stories(), current: this.current(), undo: this.undoStack(), redo: this.redoStack(), hist: new Map(this.storyHistory) };
    return () => {
      this.pause();
      this.stories.set(before.stories);
      this.current.set(before.current);
      this.selectedId.set(null);
      this.restore(before.stories.length ? before.stories[before.current] : this.snapshot());
      this.storyHistory = before.hist;
      this.undoStack.set(before.undo);
      this.redoStack.set(before.redo);
      this.committed = this.snapshot();
      this.seek(0);
      this.saveSoon();
    };
  }

  /**
   * Deshacer un reparto vuelve a las historias de antes; las fotos que se añadieron después
   * (en cualquier historia) no se pierden: se quedan en la historia que se abre, y se avisa.
   */
  private keepLater(back: () => void): () => void {
    return () => {
      const now = this.allIds();
      back();
      const had = new Set(this.allIds());
      const extra = now.map((id) => this.registry.get(id)).filter((m): m is MediaItem => !!m && !had.has(m.id) && !m.frameOf);
      if (!extra.length) return;
      const room = Math.max(0, this.maxMedia() - this.media().length);
      const put = extra.slice(0, room);
      // Las que ya no caben aquí van a una historia (o post) nueva al final: nunca se pierden en silencio.
      const rest = extra.slice(room);
      if (put.length) {
        this.media.update((l) => [...l, ...put]);
        this.ensureDefaultAudio();
        this.relayout();
        this.committed = this.snapshot();
      }
      if (rest.length) {
        this.syncCurrent();
        const base = { style: { ...this.style() }, story: { ...this.story() } };
        const all = [...this.stories()];
        for (let i = 0; i < rest.length; i += this.maxMedia()) all.push(this.storyJson(rest.slice(i, i + this.maxMedia()), base));
        this.stories.set([...all]);
        this.touch();
        this.saveSoon();
      }
      const n = extra.length;
      this.notify(() =>
        rest.length
          ? n === 1
            ? tr(this.isPost() ? 'STORE.THE_PHOTO_YOU_ADDED_AFTERWARDS_STAYS_2' : 'STORE.THE_PHOTO_YOU_ADDED_AFTERWARDS_STAYS_3')
            : put.length
              ? tr(this.isPost() ? 'STORE.THE_PHOTOS_YOU_ADDED_AFTERWARDS_STAY_2' : 'STORE.THE_PHOTOS_YOU_ADDED_AFTERWARDS_STAY_3', { p1: n })
              : tr(this.isPost() ? 'STORE.THE_PHOTOS_YOU_ADDED_AFTERWARDS_STAY_4' : 'STORE.THE_PHOTOS_YOU_ADDED_AFTERWARDS_STAY_5', { p1: n })
          : n === 1
            ? tr('STORE.THE_PHOTO_YOU_ADDED_AFTERWARDS_STAYS')
            : tr('STORE.THE_PHOTOS_YOU_ADDED_AFTERWARDS_STAY', { p1: n }),
      );
    };
  }

  /**
   * Devuelve una función que quita las historias desde la posición `from` hasta el final
   * (y que, a su vez, al deshacerse las vuelve a poner tal como estaban).
   */
  private dropStories(from: number): () => () => void {
    return () => {
      this.pause();
      this.syncCurrent();
      this.storyHistory.set(this.current(), { undo: this.undoStack(), redo: this.redoStack() });
      const all = this.stories();
      const tail = all.slice(from);
      const hist = tail.map((_, k) => this.storyHistory.get(from + k));
      this.stories.set(all.slice(0, from));
      tail.forEach((_, k) => this.storyHistory.delete(from + k));
      if (this.current() >= from) this.openStoryAt(from - 1);
      this.touch();
      this.saveSoon();
      // Lo contrario: volver a ponerlas tal como estaban.
      return () => {
        this.syncCurrent();
        this.stories.update((s) => [...s.slice(0, from), ...tail]);
        hist.forEach((h, k) => (h ? this.storyHistory.set(from + k, h) : undefined));
        this.touch();
        this.saveSoon();
        return this.dropStories(from);
      };
    };
  }

  /** Abre la historia `i` con su deshacer (sin guardar antes la abierta). */
  private openStoryAt(i: number) {
    this.current.set(i);
    this.selectedId.set(null);
    this.restore(this.stories()[i]);
    const h = this.storyHistory.get(i);
    this.undoStack.set(h?.undo ?? []);
    this.redoStack.set(h?.redo ?? []);
    this.committed = this.snapshot();
    this.seek(0);
  }

  /** Guarda el estado de la historia actual en la lista. */
  private syncCurrent() {
    if (!this.media().length) return;
    const list = [...this.stories()];
    if (!list.length) list.push('');
    list[this.current()] = this.snapshot();
    this.stories.set(list);
  }

  /** Todas las fotos y vídeos del proyecto, con la historia a la que pertenecen. */
  allItems(): { item: MediaItem; story: number }[] {
    this.syncCurrent();
    const out: { item: MediaItem; story: number }[] = [];
    this.stories().forEach((json, s) => {
      for (const m of JSON.parse(json).media as { id: string }[]) {
        const item = this.registry.get(m.id);
        if (item) out.push({ item, story: s });
      }
    });
    return out;
  }

  private allIds(): string[] {
    if (!this.stories().length) return this.media().map((m) => m.id);
    const cur = this.current();
    return this.stories().flatMap((json, i) =>
      i === cur ? this.media().map((m) => m.id) : (JSON.parse(json).media as { id: string }[]).map((m) => m.id),
    );
  }

  /** Historia nueva (en formato guardado) para unos archivos, con el primer diseño y el estilo dado. */
  private storyJson(items: MediaItem[], base: { style: StyleSettings; story: StorySettings }, keep?: string): string {
    const prev = keep ? JSON.parse(keep) : null;
    const n = items.length;
    let layout: LayoutNode;
    let presetId: string;
    let creative = null;
    if (prev && prev.media.length === n) {
      layout = prev.layout;
      presetId = prev.presetId;
      creative = prev.creative ?? null;
    } else {
      const p = this.presetsOf(n)[0];
      layout = cloneLayout(p.node);
      presetId = p.id;
    }
    const hasSound = items.some((m) => m.audioRanges.length);
    let gaveSound = hasSound;
    return JSON.stringify({
      layout,
      presetId,
      creative,
      style: { ...(prev?.style ?? base.style), blurSourceId: null },
      story: prev?.story ?? base.story,
      texts: prev?.texts ?? [],
      stickers: prev?.stickers ?? [],
      scenes: prev && prev.media.length === n ? (prev.scenes ?? []) : [],
      media: items.map((m) => {
        let audioRanges = m.audioRanges;
        if (!gaveSound && m.kind === 'video' && m.hasAudio) {
          audioRanges = [[0, MAX_STORY_SECONDS]];
          gaveSound = true;
        }
        return {
          id: m.id,
          transform: m.transform,
          trimStart: m.trimStart,
          trimEnd: m.trimEnd,
          volume: m.volume,
          audioRanges,
          keyframes: m.keyframes,
          ease: m.ease,
          fill: m.fill,
          offset: m.offset,
          holds: m.holds,
          adjust: m.adjust,
          focus: m.focus,
          smart: m.smart,
          follow: m.follow,
        };
      }),
    });
  }

  switchStory(i: number) {
    if (i === this.current() || i < 0 || i >= this.stories().length) return;
    this.pause();
    this.flushCommit();
    this.syncCurrent();
    // Deshacer/rehacer es de cada historia: se guarda el de esta y se recupera el de la otra.
    this.storyHistory.set(this.current(), { undo: this.undoStack(), redo: this.redoStack() });
    this.current.set(i);
    this.selectedId.set(null);
    this.restore(this.stories()[i]);
    const h = this.storyHistory.get(i);
    this.undoStack.set(h?.undo ?? []);
    this.redoStack.set(h?.redo ?? []);
    this.committed = this.snapshot();
    this.seek(0);
    this.saveSoon();
  }

  moveStory(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= this.stories().length) return;
    this.flushCommit();
    this.swapStories(i, j);
    // Mover es un paso propio: deshacer lo devuelve a su sitio (sin tocar lo demás).
    this.pushProjectStep(this.swapper(i, j));
  }

  private swapper(i: number, j: number): () => () => void {
    return () => {
      this.flushCommit();
      this.swapStories(i, j);
      return this.swapper(i, j);
    };
  }

  /** Cambia dos historias de sitio, cada una con su deshacer. */
  private swapStories(i: number, j: number) {
    this.syncCurrent();
    this.storyHistory.set(this.current(), { undo: this.undoStack(), redo: this.redoStack() });
    const l = [...this.stories()];
    [l[i], l[j]] = [l[j], l[i]];
    this.stories.set(l);
    const hi = this.storyHistory.get(i);
    const hj = this.storyHistory.get(j);
    if (hj) this.storyHistory.set(i, hj);
    else this.storyHistory.delete(i);
    if (hi) this.storyHistory.set(j, hi);
    else this.storyHistory.delete(j);
    const cur = this.current();
    if (cur === i) this.current.set(j);
    else if (cur === j) this.current.set(i);
    this.touch();
  }

  deleteStory(i: number) {
    if (this.stories().length <= 1) return this.clearAll();
    this.pause();
    this.flushCommit();
    const back = this.projectBack();
    this.syncCurrent();
    this.storyHistory.set(this.current(), { undo: this.undoStack(), redo: this.redoStack() });
    const l = this.stories().filter((_, k) => k !== i);
    const hist = new Map<number, { undo: string[]; redo: string[] }>();
    this.storyHistory.forEach((h, k) => {
      if (k !== i) hist.set(k > i ? k - 1 : k, h);
    });
    const cur = this.current();
    this.stories.set(l);
    this.storyHistory = hist;
    if (i === cur) this.openStoryAt(Math.max(0, i - 1));
    else if (i < cur) this.current.set(cur - 1);
    this.touch();
    this.saveSoon();
    this.pushProjectStep(back, this.isPost() ? tr('STORE.POST_DELETED') : tr('STORE.STORY_DELETED'));
  }

  /**
   * Aplica el reparto del organizador: `groups[k]` son los ids de la historia k, en orden.
   * Las historias que no cambian conservan su diseño; las demás estrenan uno.
   */
  applyOrganization(groups: string[][]) {
    this.pause();
    this.syncCurrent();
    const old = this.stories();
    const base = { style: this.style(), story: this.story() };
    const jsons: string[] = [];
    groups
      .filter((g) => g.length)
      .forEach((g, k) => {
        const items = g.map((id) => this.registry.get(id)).filter((x): x is MediaItem => !!x);
        const prev = old[k];
        const prevIds = prev ? (JSON.parse(prev).media as { id: string }[]).map((m) => m.id) : [];
        const same = prev && prevIds.length === g.length && prevIds.every((id, i) => id === g[i]);
        jsons.push(same ? prev : this.storyJson(items, base, prev));
      });
    if (!jsons.length) return this.clearAll();
    const changed = old.length !== jsons.length || jsons.some((j, k) => j !== old[k]);
    // Sin cambios (p. ej. «Listo» tal cual): se deja todo como estaba, deshacer incluido.
    if (!changed) return;
    // Para poder volver atrás: todo el proyecto como estaba (con su deshacer). Si ya había
    // un «deshacer» de proyecto (al añadir fotos que no cabían), ese lleva más atrás aún.
    // Cada cambio de proyecto es un paso: deshacer vuelve solo al anterior.
    this.flushCommit();
    const back = this.keepLater(this.projectBack());
    this.stories.set(jsons);
    const cur = Math.min(this.current(), jsons.length - 1);
    this.current.set(cur);
    this.selectedId.set(null);
    this.restore(jsons[cur]);
    this.undoStack.set([]);
    this.storyHistory.clear();
    this.redoStack.set([]);
    this.committed = this.snapshot();
    this.seek(0);
    this.saveSoon();
    // También con el botón de deshacer (y Ctrl+Z), no solo desde el aviso.
    const removed = old.reduce((n, j) => n + JSON.parse(j).media.length, 0) - jsons.reduce((n, j) => n + JSON.parse(j).media.length, 0);
    this.pushProjectStep(
      back,
      removed > 0
        ? removed === 1 ? tr('STORE.1_PHOTO_REMOVED') : tr('STORE.PHOTOS_REMOVED', { p1: removed })
        : jsons.length > 1 && jsons.length !== old.length
          ? this.isPost() ? tr('STORE.SPLIT_INTO_POSTS', { p1: jsons.length }) : tr('STORE.SPLIT_INTO_STORIES', { p1: jsons.length })
          : this.isPost() ? tr('STORE.POSTS_REORGANIZED') : tr('STORE.STORIES_REORGANIZED'),
    );
  }

  async replaceMedia(id: string, file: File) {
    const idx = this.media().findIndex((m) => m.id === id);
    if (idx < 0) return;
    this.loading.set(true);
    try {
      const fresh = await loadMedia(file);
      this.registry.set(fresh.id, fresh);
      this.persistFile(fresh);
      this.pause();
      const old = this.media()[idx];
      if (old.el instanceof HTMLVideoElement) old.el.pause();
      this.media.update((list) => list.map((m, i) => (i === idx ? fresh : m)));
      if (this.selectedId() === id) this.selectedId.set(fresh.id);
      if (this.style().blurSourceId === id) this.style.update((s) => ({ ...s, blurSourceId: fresh.id }));
      this.ensureDefaultAudio();
      this.touch();
    } catch (e) {
      this.notify((e as Error).message);
    } finally {
      this.loading.set(false);
    }
  }

  removeMedia(id: string) {
    const m = this.media().find((x) => x.id === id);
    if (!m) return;
    if (this.media().length === 1) {
      // La última foto de la única historia: no se tira el proyecto sin preguntar.
      if (this.stories().length > 1) return this.deleteStory(this.current());
      this.notify(() => (this.isPost() ? tr('STORE.IT_IS_THE_ONLY_PHOTO_OF') : tr('STORE.IT_IS_THE_ONLY_PHOTO_OF_2')));
      return;
    }
    // Quitar un marco del collage lo borra (con su foto, que si no es de otra celda pasa a oculta).
    if (m.frameOf) this.stickers.update((l) => l.filter((x) => x.id !== m.frameOf));
    this.pause();
    if (m.el instanceof HTMLVideoElement) m.el.pause();
    this.media.update((list) => list.filter((x) => x.id !== id));
    if (this.selectedId() === id) {
      this.selectedId.set(null);
      this.tab.set('layouts');
    }
    if (this.style().blurSourceId === id) this.style.update((s) => ({ ...s, blurSourceId: null }));
    this.ensureDefaultAudio();
    if (this.media().length) this.relayout();
  }

  /** Descarta el proyecto abierto (se borra también de «Recientes»). */
  clearAll() {
    const id = this.projectId();
    this.resetEditor();
    if (id) deleteProject(id).then(() => this.refreshProjects()).catch(() => undefined);
  }

  /** Deja el editor vacío (sin tocar lo guardado). */
  private resetEditor() {
    this.pause();
    // La vista vuelve a verse entera (el zoom de la historia anterior no se hereda).
    this.viewZoom.set(1);
    this.parked.set([]);
    this.registry.forEach(disposeMedia);
    this.registry.clear();
    this.media.set([]);
    this.stories.set([]);
    this.current.set(0);
    this.undoStack.set([]);
    this.storyHistory.clear();
    this.projectUndo.set([]);
    this.projectRedo.set([]);
    this.redoStack.set([]);
    this.committed = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.projectId.set(null);
    this.texts.set([]);
    this.stickers.set([]);
    this.selectedStickerId.set(null);
    this.selectedTextId.set(null);
    this.selectedId.set(null);
    this.tab.set('layouts');
    // Un proyecto nuevo empieza sin las escenas, la duración ni el estilo del anterior.
    this.scenes.set([]);
    this.style.set(defaultStyle());
    // Ni el diseño creativo (Ondas, Cristal roto…) ni el diseño elegido pasan a la historia nueva.
    this.creative.set(null);
    this.holderSlot.set(0);
    this.presetId.set('');
    this.editingScene.set(0);
    this.story.set({ durationMode: 'auto', manualDuration: 15, loopVideos: true });
    this.setClock(0);
  }

  /** Intercambia los huecos de dos medios (arrastrar y soltar). */
  swap(a: string, b: string) {
    const list = [...this.media()];
    const i = list.findIndex((m) => m.id === a);
    const j = list.findIndex((m) => m.id === b);
    if (i < 0 || j < 0 || i === j) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.media.set(list);
    this.touch();
  }

  /** Mueve el medio a otro hueco intercambiándolo con el vecino. */
  move(id: string, delta: number) {
    const list = [...this.media()];
    const i = list.findIndex((m) => m.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    this.media.set(list);
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Diseño
  // -------------------------------------------------------------------------

  /** Tras cambiar el número de archivos: mantiene el diseño creativo si sirve; si no, el primer preset. */
  private relayout() {
    const c = this.creative();
    if (c && creativeSupports(c.kind, this.media().length, this.slides())) return this.touch();
    const list = this.presets();
    this.applyPreset(this.scenes().length ? (list[Math.min(list.length - 1, this.editingScene())] ?? list[0]) : list[0]);
  }

  applyCreative(kind: CreativeKind) {
    const c = this.creative();
    // Pulsar otra vez el mismo genera una variación.
    this.creative.set({ kind, seed: c?.kind === kind ? c.seed + 1 : 1 });
    this.presetId.set('');
    this.touch();
  }

  setShape(shape: CellShape) {
    this.style.update((s) => ({ ...s, shape }));
    this.touch();
  }

  applyPreset(p: Preset | undefined) {
    if (!p) return;
    this.creative.set(null);
    this.layout.set(cloneLayout(p.node));
    this.presetId.set(p.id);
    this.touch();
  }

  /** Para diseños de 2 bloques: proporción del primero. */
  setRootRatio(first: number) {
    const l = this.layout();
    if (l.kind !== 'split' || l.children.length !== 2) return;
    l.sizes = [first, 1 - first];
    this.touch();
  }

  rotateLayout() {
    this.layout.set(transpose(this.layout()));
    this.touch();
  }

  equalizeLayout() {
    equalize(this.layout());
    this.touch();
  }

  setStyle(patch: Partial<StyleSettings>) {
    this.style.update((s) => ({ ...s, ...patch }));
    this.touch();
    // Marcos con letra propia (vídeo retro, carrete…): al llegar la fuente se vuelve a pintar.
    if (patch.frame && typeof document !== 'undefined' && document.fonts) {
      const f = '700 16px "Space Mono"';
      if (!document.fonts.check(f)) document.fonts.load(f).then(() => this.version.update((v) => v + 1)).catch(() => undefined);
    }
  }

  setStory(patch: Partial<StorySettings>) {
    this.story.update((s) => ({ ...s, ...patch }));
    this.scheduleCommit();
    if (this.clock > this.duration()) this.seek(0);
  }

  // -------------------------------------------------------------------------
  // Celda seleccionada
  // -------------------------------------------------------------------------

  select(id: string | null) {
    // Un marco del collage se edita como marco (su foto, su hueco…).
    const fm = id ? this.registry.get(id)?.frameOf : undefined;
    if (fm) return this.selectSticker(fm);
    this.selectedId.set(id);
    if (id) {
      this.selectedTextId.set(null);
      this.selectedStickerId.set(null);
      this.tab.set('cell');
    }
  }

  // ---- Encuadre (con o sin puntos de movimiento) ----

  /** Encuadre visible ahora mismo (interpolado si hay puntos). */
  currentTransform(m: MediaItem): CellTransform {
    return { ...transformAt(m, this.clock) };
  }

  /**
   * Aplica un encuadre. Sin puntos cambia el encuadre fijo; con puntos crea o
   * actualiza el punto del instante actual.
   */
  applyTransform(m: MediaItem, t: CellTransform) {
    if (!m.keyframes.length) {
      m.transform = { ...t };
    } else {
      const now = this.clock;
      const k = m.keyframes.find((x) => Math.abs(x.t - now) < KF_SNAP);
      if (k) k.transform = { ...t };
      else m.keyframes = [...m.keyframes, { t: now, transform: { ...t } }].sort((a, b) => a.t - b.t);
    }
    this.touch();
  }

  keyframeAtNow(m: MediaItem) {
    const now = this.clock;
    return m.keyframes.find((x) => Math.abs(x.t - now) < KF_SNAP) ?? null;
  }

  addKeyframe(id: string) {
    const m = this.find(id);
    if (!m) return;
    this.pause();
    const t = this.currentTransform(m);
    if (!m.keyframes.length) m.keyframes = [{ t: this.clock, transform: t }];
    else this.applyTransform(m, t);
    this.touch();
  }

  removeKeyframe(id: string) {
    const m = this.find(id);
    if (!m) return;
    const k = this.keyframeAtNow(m);
    if (!k) return;
    if (m.keyframes.length === 1) m.transform = { ...k.transform };
    m.keyframes = m.keyframes.filter((x) => x !== k);
    this.touch();
  }

  clearKeyframes(id: string) {
    const m = this.find(id);
    if (!m) return;
    m.transform = this.currentTransform(m);
    m.keyframes = [];
    this.touch();
  }

  setEase(id: string, ease: Ease) {
    const m = this.find(id);
    if (!m) return;
    m.ease = ease;
    this.touch();
  }

  jumpKeyframe(id: string, dir: 1 | -1) {
    const m = this.find(id);
    if (!m || !m.keyframes.length) return;
    this.pause();
    const now = this.clock;
    const list = dir > 0 ? m.keyframes.filter((k) => k.t > now + KF_SNAP) : m.keyframes.filter((k) => k.t < now - KF_SNAP).reverse();
    if (list[0]) this.seek(list[0].t);
  }

  /** «Rellenar»: la foto cubre la celda, sin zoom ni desplazamiento. Se mantiene el giro de 90° y se quita el encuadre automático. */
  resetTransform(id: string) {
    const m = this.find(id);
    if (!m) return;
    const q = Math.round(this.currentTransform(m).rotation / (Math.PI / 2));
    const quarter = q % 4 === 0 ? 0 : ((q % 4) * Math.PI) / 2;
    m.smart = false;
    this.applyTransform(m, { ...DEFAULT_TRANSFORM, rotation: quarter });
  }

  rotate90(id: string) {
    const m = this.find(id);
    if (!m) return;
    const t = this.currentTransform(m);
    const q = Math.round(t.rotation / (Math.PI / 2)) + 1;
    const before = t.rotation;
    t.rotation = ((q % 4) * Math.PI) / 2;
    // Si estaba encajada entera, sigue encajada después de girar (sin recortes ni bandas a la vez).
    const sc = this.editScene();
    const cell = sceneGeometry(sc).find((c) => sc.items[c.slot]?.id === id);
    if (cell && t.scale < 0.999) {
      const was = containScale(cell, m, before);
      if (Math.abs(t.scale - was) < 0.01) {
        t.scale = containScale(cell, m, t.rotation);
        t.x = 0;
        t.y = 0;
      }
    }
    this.applyTransform(m, t);
  }

  /** «Enderezar»: gira la foto para poner rectas sus líneas (horizonte, edificios…) y la amplía lo justo. */
  straighten(id: string) {
    const m = this.find(id);
    if (!m || m.frameOf) return;
    const el = m.el as HTMLImageElement | HTMLVideoElement;
    const deg = straightenDeg(el, m.width, m.height);
    if (deg === null) {
      this.notify(() => tr('STORE.I_CAN_T_FIND_CLEAR_LINES'));
      return;
    }
    const t = this.currentTransform(m);
    // Se respeta el cuarto de vuelta que ya tenga (Girar 90°): solo se corrige la inclinación.
    const q = Math.round(t.rotation / (Math.PI / 2));
    const rot = (q * Math.PI) / 2 + (-deg * Math.PI) / 180;
    if (Math.abs(rot - t.rotation) < 0.005) {
      this.notify(() => tr('STORE.IT_IS_ALREADY_STRAIGHT'));
      return;
    }
    // La foto girada sigue cubriendo el hueco sola (ver coverScale): el zoom se queda como estaba.
    const scale = t.scale;
    this.applyTransform(m, { ...t, rotation: rot, scale });
    this.notify(() => tr('STORE.STRAIGHTENED', { p1: n1(Math.abs(deg) < 0.05 ? 0 : -deg) })); // (sin «-0,0»)
  }

  fitInside(id: string) {
    const m = this.find(id);
    if (!m) return;
    // El hueco de esa foto en la escena que se edita.
    const sc = this.editScene();
    const cell = sceneGeometry(sc).find((c) => sc.items[c.slot]?.id === id);
    if (!cell) return;
    const t = this.currentTransform(m);
    this.applyTransform(m, { ...t, scale: containScale(cell, m, t.rotation), x: 0, y: 0 });
  }

  /** Doble toque: rellenar el hueco centrada; si ya lo estaba, encajarla entera. */
  toggleFill(id: string) {
    const m = this.find(id);
    if (!m) return;
    // Marco del collage: doble toque lo amplía hasta llenar la celda (o vuelve a verse entero).
    if (m.frameOf) {
      const s = this.stickers().find((x) => x.id === m.frameOf);
      if (!s) return;
      this.resetTransform(id);
      this.updateSticker(s.id, { fillCell: !s.fillCell, w: 620, rotation: 0 });
      return;
    }
    const t = this.currentTransform(m);
    const isDefault = Math.abs(t.scale - 1) < 0.01 && Math.abs(t.x) < 0.005 && Math.abs(t.y) < 0.005 && Math.abs(t.rotation) < 0.001;
    if (isDefault) this.fitInside(id);
    else this.resetTransform(id);
  }

  setTrim(id: string, start: number, end: number) {
    const m = this.find(id);
    if (!m || m.kind !== 'video') return;
    const a = Math.max(0, Math.min(start, end - 0.2));
    const b = Math.min(m.duration, Math.max(end, a + 0.2));
    m.trimStart = a;
    m.trimEnd = b;
    this.touch();
    // Al soltar: el momento actual vuelve dentro de la historia (que puede haberse acortado)
    // y el lienzo enseña ese momento, no el último fotograma que se vio al recortar.
    if (this.trimTimer) clearTimeout(this.trimTimer);
    this.trimTimer = setTimeout(() => {
      this.trimTimer = null;
      if (!this.playing()) this.seek(Math.min(this.time(), Math.max(0, this.duration() - 0.05)));
    }, 350);
  }
  private trimTimer: ReturnType<typeof setTimeout> | null = null;

  // -------------------------------------------------------------------------
  // Tiempo de cada vídeo: relleno, inicio y pausas
  // -------------------------------------------------------------------------

  setFill(id: string, fill: FillMode) {
    const m = this.find(id);
    if (!m) return;
    m.fill = fill;
    this.touch();
    this.seek(this.clock);
  }

  setOffset(id: string, offset: number) {
    const m = this.find(id);
    if (!m) return;
    m.offset = Math.max(0, offset);
    this.touch();
    this.seek(this.clock);
  }

  addHold(id: string) {
    const m = this.find(id);
    if (!m) return;
    const d = this.duration();
    const at = Math.min(Math.max(this.clock, m.offset), Math.max(0, d - 1));
    m.holds = [...m.holds, [at, Math.min(d, at + 1)]];
    this.touch();
    this.seek(this.clock);
  }

  setHold(id: string, i: number, a: number, b: number) {
    const m = this.find(id);
    if (!m || !m.holds[i]) return;
    m.holds[i] = [Math.min(a, b), Math.max(a, b)];
    this.touch();
    this.seek(this.clock);
  }

  removeHold(id: string, i: number) {
    const m = this.find(id);
    if (!m) return;
    m.holds = m.holds.filter((_, k) => k !== i);
    this.touch();
    this.seek(this.clock);
  }

  // -------------------------------------------------------------------------
  // Audio
  // -------------------------------------------------------------------------

  private ensureDefaultAudio() {
    const vids = this.videos();
    if (vids.some((v) => v.audioRanges.length)) return;
    const first = vids.find((v) => v.hasAudio);
    if (first) first.audioRanges = [[0, MAX_STORY_SECONDS]];
  }

  setVolume(id: string, v: number) {
    const m = this.find(id);
    if (!m) return;
    m.volume = v;
    this.touch();
  }

  /** Las franjas de sonido de un vídeo silenciado, para devolvérselas al activarlo otra vez. */
  private mutedRanges = new Map<string, [number, number][]>();

  setSoundOn(id: string, on: boolean) {
    const m = this.find(id);
    if (!m) return;
    if (on) {
      const kept = this.mutedRanges.get(id);
      m.audioRanges = kept?.length ? kept.map((r) => [...r] as [number, number]) : [[0, MAX_STORY_SECONDS]];
      this.mutedRanges.delete(id);
    } else {
      if (m.audioRanges.length) this.mutedRanges.set(id, m.audioRanges.map((r) => [...r] as [number, number]));
      m.audioRanges = [];
    }
    this.touch();
  }

  soloAudio(id: string) {
    for (const v of this.videos()) v.audioRanges = v.id === id ? [[0, MAX_STORY_SECONDS]] : [];
    this.touch();
  }

  allAudio() {
    for (const v of this.videos()) if (v.hasAudio) v.audioRanges = [[0, MAX_STORY_SECONDS]];
    this.touch();
  }

  addRange(id: string) {
    const m = this.find(id);
    if (!m) return;
    const d = this.duration();
    const last = m.audioRanges.reduce((acc, r) => Math.max(acc, Math.min(r[1], d)), 0);
    const start = last >= d - 0.5 ? 0 : last;
    m.audioRanges = [...m.audioRanges, [start, d]];
    this.touch();
  }

  setRange(id: string, idx: number, a: number, b: number) {
    const m = this.find(id);
    if (!m || !m.audioRanges[idx]) return;
    m.audioRanges[idx] = [Math.min(a, b), Math.max(a, b)];
    this.touch();
  }

  removeRange(id: string, idx: number) {
    const m = this.find(id);
    if (!m) return;
    m.audioRanges = m.audioRanges.filter((_, i) => i !== idx);
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Reproducción (vista previa)
  // -------------------------------------------------------------------------

  /**
   * Reloj de la vista previa. `clock` es el tiempo exacto (lo usan el lienzo y los vídeos);
   * la señal `time` se actualiza unas 10 veces por segundo, lo justo para la interfaz, así
   * Angular no tiene que redibujar los paneles en cada fotograma.
   */
  private clock = 0;
  private lastTick = 0;
  private lastUi = 0;

  /** Tiempo exacto de la historia en este momento. */
  now() {
    return this.clock;
  }

  private setClock(t: number, ui = true) {
    this.clock = t;
    if (ui) {
      this.time.set(t);
      // Mientras se reproduce, el panel marca la escena que se ve.
      if (this.playing()) this.followScene();
    }
  }

  play() {
    if (!this.isVideo()) return;
    if (this.clock >= this.duration() - 0.05) this.setClock(0);
    this.lastTick = performance.now();
    this.playing.set(true);
    this.syncVideos(true);
  }

  pause() {
    this.playing.set(false);
    for (const v of this.videos()) (v.el as HTMLVideoElement).pause();
    this.time.set(this.clock);
    this.followScene();
  }

  toggle() {
    this.playing() ? this.pause() : this.play();
  }

  seek(t: number) {
    this.setClock(Math.max(0, Math.min(t, this.duration())));
    this.lastTick = performance.now();
    this.syncVideos(true);
    this.followScene();
  }

  /** La escena que se edita es la que se ve en ese instante (y sus barras, las suyas). */
  /** Si lo que se ve ahora es la escena que se edita (si no, sus barras no se enseñan: quedarían sueltas). */
  readonly showsEditing = computed(() => {
    const sc = this.scenes();
    if (sc.length < 2) return true;
    const t = this.time();
    let i = 0;
    sc.forEach((s, j) => {
      if (s.start <= t + 1e-6) i = j;
    });
    if (i !== this.editingScene()) return false;
    // Mientras entra (en plena transición) aún se ve la anterior: sus barras no caerían en sus líneas.
    const seg = sc[i];
    return !(i > 0 && seg.transition !== 'cut' && t < seg.start + transitionLen(sc, i));
  });

  private followScene() {
    const sc = this.scenes();
    if (this.restoring || sc.length < 2) return;
    let i = 0;
    sc.forEach((s, j) => {
      if (s.start <= this.clock + 1e-6) i = j;
    });
    if (i === this.editingScene()) return;
    this.syncScene();
    const seg = this.scenes()[i];
    this.editingScene.set(i);
    this.layout.set(seg.layout);
    this.creative.set(seg.creative);
    this.presetId.set(seg.presetId);
    // La forma de las celdas también es de cada escena.
    if (seg.shape !== undefined) this.style.update((st) => ({ ...st, shape: seg.shape }));
    this.version.update((v) => v + 1);
  }

  /** Muestra un instante concreto de un vídeo (al recortar). */
  previewFrame(id: string, sourceTime: number) {
    this.pause();
    const m = this.find(id);
    if (m && m.el instanceof HTMLVideoElement) m.el.currentTime = sourceTime;
  }

  /** ¿Algún vídeo que debería estar sonando aún no tiene datos? Entonces el reloj espera. */
  private waitingForVideo(t: number) {
    const D = this.duration();
    return this.videos().some((m) => {
      if (!frameAt(m, t, D).moving) return false;
      const el = m.el as HTMLVideoElement;
      return el.seeking || el.readyState < 3;
    });
  }

  /** Llamado en cada fotograma de animación. */
  tick(now: number) {
    if (!this.playing()) {
      this.lastTick = now;
      return;
    }
    const dt = Math.min(0.1, Math.max(0, (now - this.lastTick) / 1000));
    this.lastTick = now;
    let t = this.clock;
    // Si un vídeo se queda sin datos (está cargando o buscando), la historia espera en vez
    // de adelantarse: así no hay tirones ni saltos para alcanzarla.
    if (!this.waitingForVideo(t)) t += dt;
    const d = this.duration();
    let wrapped = false;
    if (t >= d) {
      if (this.stopAtEnd) {
        // Vista previa tipo Instagram: al acabar, se para y avisa (pasa a la siguiente historia).
        this.setClock(d, true);
        this.pause();
        this.ended.update((n) => n + 1);
        return;
      }
      t = 0;
      wrapped = true;
    }
    const ui = wrapped || now - this.lastUi > 100;
    if (ui) this.lastUi = now;
    this.setClock(t, ui);
    this.syncVideos(wrapped);
  }

  /** Con la vista previa abierta: no repetir al acabar, sino parar y avisar en `ended`. */
  stopAtEnd = false;
  readonly ended = signal(0);

  inRange(m: MediaItem, t: number) {
    return m.audioRanges.some(([a, b]) => t >= a && t < b);
  }

  private syncVideos(force: boolean) {
    const t = this.clock;
    const playing = this.playing();
    const D = this.duration();
    for (const m of this.videos()) {
      const el = m.el as HTMLVideoElement;
      const f = frameAt(m, t, D);
      const base = playbackRate(m, D);
      const target = m.trimStart + f.local;
      const diff = (target - el.currentTime) / base;
      // Se reproduce solo cuando avanza: antes de empezar, en una pausa o congelado, se queda quieto.
      const shouldPlay = playing && f.moving;
      if (force || (Math.abs(diff) > 0.5 && !el.seeking)) {
        // Salto real (inicio, bucle, recorte o mucho desfase): se busca el punto.
        el.currentTime = target;
        if (el.playbackRate !== base) el.playbackRate = base;
      } else if (shouldPlay && !el.seeking) {
        // Desfase pequeño: se corrige con suavidad (±5 %) sin que se note.
        const rate = base * (Math.abs(diff) < 0.08 ? 1 : diff > 0 ? 1.05 : 0.95);
        if (Math.abs(el.playbackRate - rate) > 1e-3) el.playbackRate = rate;
      } else if (!shouldPlay && !el.seeking && Math.abs(target - el.currentTime) > 0.05) {
        // Quieto: muestra el fotograma exacto (inicio, pausa o último fotograma).
        el.currentTime = target;
      }
      const audible = playing && m.hasAudio && m.volume > 0 && this.inRange(m, t);
      if (el.muted === audible) el.muted = !audible;
      if (Math.abs(el.volume - m.volume) > 0.001) {
        try {
          el.volume = m.volume;
        } catch {
          /* iOS: volumen de solo lectura */
        }
      }
      if (shouldPlay && el.paused) el.play().catch(() => undefined);
      if (!shouldPlay && !el.paused) el.pause();
    }
  }

  find(id: string) {
    return this.media().find((m) => m.id === id);
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
