import { Injectable, computed, signal } from '@angular/core';
import { LayoutNode, Preset, cloneLayout, equalize, presetsFor, transpose } from './layout';
import { disposeMedia, isSupportedFile, loadMedia } from './media-loader';
import {
  DEFAULT_TRANSFORM,
  MAX_MEDIA,
  MAX_STORY_SECONDS,
  CellTransform,
  Ease,
  MediaItem,
  StorySettings,
  StyleSettings,
} from './models';
import { Scene, containScale, sceneGeometry, transformAt } from './render';
import { FillMode, frameAt, naturalSpan, playbackRate } from './timing';
import { askPersistentStorage, clearSession, loadSession, putFile, saveState } from './persistence';
import { CellShape, CreativeKind, CreativeLayout, creativeSupports } from './shapes';

export interface NoticeAction {
  label: string;
  icon?: string;
  run: () => void;
}

export interface Notice {
  text: string;
  action?: NoticeAction;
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

export type PanelTab = 'layouts' | 'style' | 'audio' | 'cell';

/**
 * Estado del editor. Los objetos MediaItem y el árbol de diseño se mutan en sitio
 * (gestos a 60 fps) y se avisa con `touch()` para que la vista se actualice.
 */
@Injectable({ providedIn: 'root' })
export class EditorStore {
  readonly media = signal<MediaItem[]>([]);
  readonly layout = signal<LayoutNode>({ kind: 'leaf', slot: 0 });
  readonly presetId = signal<string>('L');
  readonly creative = signal<CreativeLayout | null>(null);
  readonly style = signal<StyleSettings>({
    background: 'white',
    color: '#111111',
    blurSourceId: null,
    gap: 0,
    padding: 0,
    radius: 0,
    shape: 'rect',
  });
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

  /** Vista previa a pantalla completa. */
  readonly previewing = signal(false);
  readonly messages = signal<Notice[]>([]);

  /** Se incrementa en cada mutación en sitio. */
  readonly version = signal(0);

  // Reproducción
  readonly playing = signal(false);
  readonly time = signal(0);

  readonly videos = computed(() => this.media().filter((m) => m.kind === 'video'));
  readonly hasVideo = computed(() => this.videos().length > 0);
  readonly presets = computed<Preset[]>(() => presetsFor(this.media().length));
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

  readonly duration = computed(() => {
    const s = this.story();
    if (!this.hasVideo()) return 0;
    const d = s.durationMode === 'auto' ? this.autoDuration() : s.manualDuration;
    return Math.max(0.5, Math.min(MAX_STORY_SECONDS, d));
  });

  readonly scene = computed<Scene>(() => {
    this.version();
    return {
      layout: this.layout(),
      creative: this.creative(),
      items: this.media().map((m) => ({ id: m.id, transform: m.transform, keyframes: m.keyframes, ease: m.ease })),
      style: this.style(),
    };
  });

  touch() {
    this.version.update((v) => v + 1);
    this.scheduleCommit();
  }

  // -------------------------------------------------------------------------
  // Deshacer / rehacer
  // Se guarda una foto del estado cuando los cambios se calman (400 ms), así un
  // arrastre o un pellizco entero cuenta como un solo paso.
  // -------------------------------------------------------------------------

  private registry = new Map<string, MediaItem>();
  readonly undoStack = signal<string[]>([]);
  readonly redoStack = signal<string[]>([]);
  readonly canUndo = computed(() => this.undoStack().length > 0 || this.pendingCommit());
  readonly canRedo = computed(() => this.redoStack().length > 0);
  private readonly pendingCommit = signal(false);
  private committed: string | null = null;
  private commitTimer: ReturnType<typeof setTimeout> | null = null;
  private restoring = false;

  private snapshot(): string {
    return JSON.stringify({
      layout: this.layout(),
      presetId: this.presetId(),
      creative: this.creative(),
      style: this.style(),
      story: this.story(),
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
      })),
    });
  }

  private scheduleCommit() {
    if (this.restoring) return;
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

  private flushCommit() {
    if (this.commitTimer) clearTimeout(this.commitTimer);
    this.commitTimer = null;
    this.pendingCommit.set(false);
    const now = this.snapshot();
    if (this.committed !== null && now !== this.committed) {
      this.undoStack.update((u) => [...u.slice(-99), this.committed!]);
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
    this.notify('No se ha podido guardar en el navegador (¿falta espacio?). Al recargar podrías perder los cambios.');
  }

  /** Guarda ya (por ejemplo, antes de recargar la página). */
  async saveNow() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (!this.media().length) return;
    await saveState(this.snapshot(), this.media().map((m) => m.id)).catch(() => undefined);
  }

  private saveSoon() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      if (!this.media().length) return;
      saveState(this.snapshot(), this.media().map((m) => m.id)).catch(() => this.warnSave());
    }, 600);
  }

  /** Al abrir la página: recupera la última historia guardada. */
  async restoreSession() {
    this.loading.set(true);
    try {
      const saved = await loadSession();
      if (!saved || this.media().length) return;
      const ids: string[] = JSON.parse(saved.json).media.map((m: { id: string }) => m.id);
      for (const id of ids) {
        const f = saved.files.find((x) => x.id === id);
        if (!f) continue;
        try {
          this.registry.set(id, await loadMedia(f.file, id));
        } catch {
          /* archivo dañado: se omite */
        }
      }
      if (!this.registry.size) return;
      this.restore(saved.json);
      this.notify('Se ha recuperado tu última historia.');
    } catch {
      /* sin IndexedDB (modo privado, etc.) */
    } finally {
      this.loading.set(false);
    }
  }

  undo() {
    this.flushCommit();
    const u = this.undoStack();
    if (!u.length) return;
    const prev = u[u.length - 1];
    this.undoStack.set(u.slice(0, -1));
    this.redoStack.update((r) => [...r, this.committed ?? this.snapshot()]);
    this.restore(prev);
  }

  redo() {
    this.flushCommit();
    const r = this.redoStack();
    if (!r.length) return;
    const next = r[r.length - 1];
    this.redoStack.set(r.slice(0, -1));
    this.undoStack.update((u) => [...u, this.committed ?? this.snapshot()]);
    this.restore(next);
  }

  private restore(json: string) {
    const s = JSON.parse(json);
    this.restoring = true;
    this.pause();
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
      items.push(item);
    }
    this.media.set(items);
    this.layout.set(s.layout);
    this.presetId.set(s.presetId);
    this.creative.set(s.creative ?? null);
    this.style.set(s.style);
    this.story.set(s.story);
    if (!items.some((m) => m.id === this.selectedId())) {
      this.selectedId.set(null);
      if (this.tab() === 'cell') this.tab.set('layouts');
    }
    this.version.update((v) => v + 1);
    this.committed = json;
    this.restoring = false;
    this.seek(Math.min(this.clock, this.duration()));
  }

  /** Aviso breve. Con `action`, el aviso muestra un botón y no se cierra solo. */
  notify(text: string, action?: NoticeAction) {
    this.messages.update((m) => [...m, { text, action }]);
  }

  // -------------------------------------------------------------------------
  // Medios
  // -------------------------------------------------------------------------

  async addFiles(files: FileList | File[]) {
    const list = Array.from(files).filter(isSupportedFile);
    const room = MAX_MEDIA - this.media().length;
    if (list.length > room) this.notify(`Máximo ${MAX_MEDIA} archivos: se han añadido ${Math.max(0, room)}.`);
    const take = list.slice(0, Math.max(0, room));
    if (!take.length) return;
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
    this.media.update((m) => [...m, ...added]);
    this.ensureDefaultAudio();
    this.relayout();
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
    if (this.media().length === 1) return this.clearAll();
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

  clearAll() {
    this.pause();
    this.registry.forEach(disposeMedia);
    this.registry.clear();
    this.media.set([]);
    this.undoStack.set([]);
    this.redoStack.set([]);
    this.committed = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    clearSession().catch(() => undefined);
    this.selectedId.set(null);
    this.tab.set('layouts');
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
    if (c && creativeSupports(c.kind, this.media().length)) return this.touch();
    this.applyPreset(this.presets()[0]);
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
    this.selectedId.set(id);
    if (id) this.tab.set('cell');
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

  resetTransform(id: string) {
    const m = this.find(id);
    if (!m) return;
    this.applyTransform(m, { ...DEFAULT_TRANSFORM });
  }

  rotate90(id: string) {
    const m = this.find(id);
    if (!m) return;
    const t = this.currentTransform(m);
    const q = Math.round(t.rotation / (Math.PI / 2)) + 1;
    t.rotation = ((q % 4) * Math.PI) / 2;
    this.applyTransform(m, t);
  }

  fitInside(id: string) {
    const m = this.find(id);
    if (!m) return;
    const slot = this.media().indexOf(m);
    const cell = sceneGeometry(this.scene()).find((c) => c.slot === slot);
    if (!cell) return;
    const t = this.currentTransform(m);
    this.applyTransform(m, { ...t, scale: containScale(cell, m, t.rotation), x: 0, y: 0 });
  }

  setTrim(id: string, start: number, end: number) {
    const m = this.find(id);
    if (!m || m.kind !== 'video') return;
    const a = Math.max(0, Math.min(start, end - 0.2));
    const b = Math.min(m.duration, Math.max(end, a + 0.2));
    m.trimStart = a;
    m.trimEnd = b;
    this.touch();
  }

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

  setSoundOn(id: string, on: boolean) {
    const m = this.find(id);
    if (!m) return;
    m.audioRanges = on ? [[0, MAX_STORY_SECONDS]] : [];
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
    if (ui) this.time.set(t);
  }

  play() {
    if (!this.hasVideo()) return;
    if (this.clock >= this.duration() - 0.05) this.setClock(0);
    this.lastTick = performance.now();
    this.playing.set(true);
    this.syncVideos(true);
  }

  pause() {
    this.playing.set(false);
    for (const v of this.videos()) (v.el as HTMLVideoElement).pause();
    this.time.set(this.clock);
  }

  toggle() {
    this.playing() ? this.pause() : this.play();
  }

  seek(t: number) {
    this.setClock(Math.max(0, Math.min(t, this.duration())));
    this.lastTick = performance.now();
    this.syncVideos(true);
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
      t = 0;
      wrapped = true;
    }
    const ui = wrapped || now - this.lastUi > 100;
    if (ui) this.lastUi = now;
    this.setClock(t, ui);
    this.syncVideos(wrapped);
  }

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

  private find(id: string) {
    return this.media().find((m) => m.id === id);
  }
}
