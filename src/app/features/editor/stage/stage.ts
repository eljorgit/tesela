import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { DividerInfo, MIN_SIZE } from '../../../core/layout';
import { BASE_H, BASE_W, CellTransform } from '../../../core/models';
import { previewDrawable } from '../../../core/frame-cache';
import { Drawable, layoutAtBase, renderScene, sceneGeometry } from '../../../core/render';
import { polyToSvg } from '../../../core/shapes';

interface Pt {
  x: number;
  y: number;
}

interface Gesture {
  mediaId: string;
  cellW: number;
  cellH: number;
  base: CellTransform;
  basePts: Map<number, Pt>;
  moved: boolean;
  t0: number;
}

const SNAPS = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4];

@Component({
  selector: 'app-stage',
  host: { '(pointerdown)': 'onBackgroundDown($event)' },
  templateUrl: './stage.html',
  styleUrl: './stage.scss',
})
export class Stage implements AfterViewInit, OnDestroy {
  readonly store = inject(EditorStore);
  private host = inject(ElementRef<HTMLElement>);
  private canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private overlayRef = viewChild.required<ElementRef<HTMLDivElement>>('overlay');
  private videoHost = viewChild.required<ElementRef<HTMLDivElement>>('videoHost');

  /** Tamaño en CSS px del lienzo. */
  readonly w = signal(270);
  readonly h = signal(480);
  readonly k = computed(() => this.w() / BASE_W);
  readonly dragLabel = signal<{ text: string; x: number; y: number } | null>(null);

  /** Arrastre para intercambiar celdas (tras mantener pulsado). */
  readonly swapDrag = signal<{ fromId: string; thumb: string; x: number; y: number; overId: string | null } | null>(null);
  private longPress: ReturnType<typeof setTimeout> | null = null;

  readonly geometry = computed(() => {
    this.store.version();
    const scene = this.store.scene();
    return {
      cells: sceneGeometry(scene),
      dividers: scene.creative ? [] : layoutAtBase(scene.layout, scene.style).dividers,
    };
  });

  readonly cells = computed(() => {
    const k = this.k();
    const media = this.store.media();
    return this.geometry().cells.map((c) => ({
      // clip-path en % de la caja: así solo responde el área de la forma.
      clip: c.poly
        ? `polygon(${c.poly.map(([px, py]) => `${(((px - c.x) / c.w) * 100).toFixed(2)}% ${(((py - c.y) / c.h) * 100).toFixed(2)}%`).join(',')})`
        : null,
      outline: c.poly
        ? polyToSvg(c.poly, 0, 0, k)
        : polyToSvg([[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]], 0, 0, k),
      slot: c.slot,
      id: media[c.slot]?.id ?? '',
      kind: media[c.slot]?.kind ?? 'image',
      animated: (media[c.slot]?.keyframes.length ?? 0) > 0,
      hasAudio: media[c.slot]?.kind === 'video' && !!media[c.slot]?.hasAudio,
      soundOn: (media[c.slot]?.audioRanges.length ?? 0) > 0,
      x: c.x * k,
      y: c.y * k,
      w: c.w * k,
      h: c.h * k,
    }));
  });

  readonly dividers = computed(() => {
    const k = this.k();
    return this.geometry().dividers.map((d) => ({ d, x: d.x * k, y: d.y * k, len: d.length * k }));
  });

  private raf = 0;
  private ro?: ResizeObserver;
  private dirty = true;
  private pointers = new Map<number, Pt>();
  private gesture: Gesture | null = null;

  constructor() {
    effect(() => {
      // Cualquier cambio de estado → repintar.
      this.store.scene();
      this.store.time();
      this.w();
      this.dirty = true;
    });
    effect(() => {
      // Los <video> deben estar en el DOM (Safari no decodifica si no).
      const host = this.videoHost().nativeElement;
      for (const m of this.store.videos()) {
        if (m.el.parentElement !== host) {
          host.appendChild(m.el);
          m.el.addEventListener('seeked', () => (this.dirty = true));
          m.el.addEventListener('loadeddata', () => (this.dirty = true));
        }
      }
    });
  }

  ngAfterViewInit() {
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.host.nativeElement);
    this.fit();
    const loop = (now: number) => {
      this.store.tick(now);
      // Con la vista previa a pantalla completa abierta, el lienzo de edición no se pinta.
      if (!this.store.previewing() && (this.dirty || this.framesChanged())) this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
  }

  private fit() {
    const r = this.host.nativeElement.getBoundingClientRect();
    let h = r.height;
    let w = (h * BASE_W) / BASE_H;
    if (w > r.width) {
      w = r.width;
      h = (w * BASE_H) / BASE_W;
    }
    this.w.set(Math.floor(w));
    this.h.set(Math.floor(h));
    const cv = this.canvasRef().nativeElement;
    // Vista previa: hasta 2x de densidad (más no se aprecia y cuesta mucho en el móvil).
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.min(BASE_W, Math.round(Math.floor(w) * dpr));
    cv.width = pw;
    cv.height = Math.round((pw * BASE_H) / BASE_W);
    this.dirty = true;
  }

  /** Solo se repinta si algún vídeo tiene un fotograma nuevo (no a cada refresco de pantalla). */
  private lastFrames = '';
  private framesChanged() {
    if (!this.store.playing()) return false;
    const sig = this.store
      .videos()
      .map((m) => (m.el as HTMLVideoElement).currentTime.toFixed(3))
      .join('|') + '@' + this.store.now().toFixed(2);
    if (sig === this.lastFrames) return false;
    this.lastFrames = sig;
    return true;
  }

  private draw() {
    this.dirty = false;
    const cv = this.canvasRef().nativeElement;
    const ctx = cv.getContext('2d', { alpha: false });
    if (!ctx) return;
    const drawables = new Map<string, Drawable | null>();
    for (const m of this.store.media()) drawables.set(m.id, previewDrawable(m.id, m.el));
    renderScene(ctx, cv.width, cv.height, this.store.scene(), drawables, true, this.store.now());
  }

  // -------------------------------------------------------------------------
  // Gestos sobre las celdas: 1 dedo = mover, 2 dedos = zoom + giro, toque = opciones
  // -------------------------------------------------------------------------

  /** Tocar fuera de las fotos (fondo o huecos) quita la selección. */
  onBackgroundDown(e: PointerEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.cell, .divider')) return;
    if (this.pointers.size) return;
    this.store.selectedId.set(null);
  }

  onPointerDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('.divider')) return;
    // Un dedo nuevo fuera de las celdas y sin gesto en curso: es un toque en el fondo.
    if (!this.gesture && !(e.target as HTMLElement).closest('.cell')) return;
    const overlay = this.overlayRef().nativeElement;
    overlay.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!this.gesture) {
      const cellEl = (e.target as HTMLElement).closest<HTMLElement>('.cell');
      const id = cellEl?.dataset['id'];
      const m = this.store.media().find((x) => x.id === id);
      if (!m || !cellEl) return;
      const r = cellEl.getBoundingClientRect();
      if (m.keyframes.length) this.store.pause();
      this.gesture = {
        mediaId: m.id,
        cellW: r.width,
        cellH: r.height,
        base: this.store.currentTransform(m),
        basePts: new Map(),
        moved: false,
        t0: performance.now(),
      };
      this.startLongPress(m.id, e.clientX, e.clientY);
    } else {
      this.cancelLongPress();
    }
    this.rebase();
    e.preventDefault();
  }

  private startLongPress(id: string, x: number, y: number) {
    this.cancelLongPress();
    this.longPress = setTimeout(() => {
      this.longPress = null;
      const g = this.gesture;
      if (!g || g.moved || this.pointers.size !== 1 || this.store.media().length < 2) return;
      const m = this.store.media().find((x) => x.id === id);
      if (!m) return;
      // Deshace cualquier micro-movimiento y entra en modo intercambio.
      this.store.applyTransform(m, g.base);
      navigator.vibrate?.(15);
      this.swapDrag.set({ fromId: id, thumb: m.thumb, x, y, overId: null });
    }, 420);
  }

  private cancelLongPress() {
    if (this.longPress) clearTimeout(this.longPress);
    this.longPress = null;
  }

  private cellIdAt(x: number, y: number): string | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    return el?.closest<HTMLElement>('.cell')?.dataset['id'] ?? null;
  }

  private rebase() {
    const g = this.gesture;
    if (!g) return;
    const m = this.store.media().find((x) => x.id === g.mediaId);
    if (m) g.base = this.store.currentTransform(m);
    g.basePts = new Map([...this.pointers].map(([k, v]) => [k, { ...v }]));
  }

  onPointerMove(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const sd = this.swapDrag();
    if (sd) {
      const over = this.cellIdAt(e.clientX, e.clientY);
      this.swapDrag.set({ ...sd, x: e.clientX, y: e.clientY, overId: over && over !== sd.fromId ? over : null });
      return;
    }
    const g = this.gesture;
    if (!g) return;
    const m = this.store.media().find((x) => x.id === g.mediaId);
    if (!m) return;
    const ids = [...g.basePts.keys()].filter((id) => this.pointers.has(id));
    if (ids.length === 1) {
      const p0 = g.basePts.get(ids[0])!;
      const p = this.pointers.get(ids[0])!;
      const dx = p.x - p0.x;
      const dy = p.y - p0.y;
      if (!g.moved && Math.hypot(dx, dy) < 6) return;
      g.moved = true;
      this.cancelLongPress();
      this.store.applyTransform(m, { ...g.base, x: g.base.x + dx / g.cellW, y: g.base.y + dy / g.cellH });
    } else if (ids.length >= 2) {
      const a0 = g.basePts.get(ids[0])!;
      const b0 = g.basePts.get(ids[1])!;
      const a = this.pointers.get(ids[0])!;
      const b = this.pointers.get(ids[1])!;
      const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const ang0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g.moved = true;
      this.store.applyTransform(m, {
        scale: clamp(g.base.scale * (d / d0), 0.2, 12),
        rotation: snapAngle(g.base.rotation + (ang - ang0)),
        x: g.base.x + (mid.x - mid0.x) / g.cellW,
        y: g.base.y + (mid.y - mid0.y) / g.cellH,
      });
    }
  }

  onPointerUp(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    const sd = this.swapDrag();
    if (sd) {
      if (this.pointers.size === 0) {
        if (sd.overId && e.type !== 'pointercancel') this.store.swap(sd.fromId, sd.overId);
        this.swapDrag.set(null);
        this.gesture = null;
      }
      return;
    }
    this.cancelLongPress();
    const g = this.gesture;
    if (!g) return;
    if (this.pointers.size === 0) {
      if (!g.moved && performance.now() - g.t0 < 400) {
        this.store.select(g.mediaId);
      }
      this.gesture = null;
    } else {
      this.rebase();
    }
  }

  onWheel(e: WheelEvent) {
    const cellEl = (e.target as HTMLElement).closest<HTMLElement>('.cell');
    const m = this.store.media().find((x) => x.id === cellEl?.dataset['id']);
    if (!m) return;
    e.preventDefault();
    const t = this.store.currentTransform(m);
    if (m.keyframes.length) this.store.pause();
    if (e.shiftKey || e.altKey) t.rotation = snapAngle(t.rotation + e.deltaY * 0.003);
    else t.scale = clamp(t.scale * Math.exp(-e.deltaY * 0.0015), 0.2, 12);
    this.store.applyTransform(m, t);
  }

  // -------------------------------------------------------------------------
  // Separadores arrastrables
  // -------------------------------------------------------------------------

  private divDrag: { info: DividerInfo; start: Pt; sizes: number[] } | null = null;

  onDividerDown(e: PointerEvent, info: DividerInfo) {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.divDrag = { info, start: { x: e.clientX, y: e.clientY }, sizes: [...info.node.sizes] };
  }

  onDividerMove(e: PointerEvent) {
    const dd = this.divDrag;
    if (!dd) return;
    const { info } = dd;
    const deltaPx = info.dir === 'h' ? e.clientX - dd.start.x : e.clientY - dd.start.y;
    const deltaBase = deltaPx / this.k();
    const i = info.index;
    const pair = dd.sizes[i] + dd.sizes[i + 1];
    let a = dd.sizes[i] + deltaBase / info.avail;
    a = clamp(a, MIN_SIZE, pair - MIN_SIZE);
    // Imán suave a 1/4, 1/3, 1/2… dentro del par
    const frac = a / pair;
    for (const s of SNAPS) if (Math.abs(frac - s) < 0.012) a = s * pair;
    info.node.sizes[i] = a;
    info.node.sizes[i + 1] = pair - a;
    const pct = Math.round((a / pair) * 100);
    this.dragLabel.set({ text: `${pct}% · ${100 - pct}%`, x: e.clientX, y: e.clientY });
    this.store.touch();
  }

  onDividerUp() {
    this.divDrag = null;
    this.dragLabel.set(null);
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function snapAngle(r: number) {
  const q = Math.PI / 2;
  const n = Math.round(r / q);
  return Math.abs(r - n * q) < (4 * Math.PI) / 180 ? n * q : r;
}
