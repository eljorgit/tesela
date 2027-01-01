import { pct as fmtPct } from '../../../core/format';
import { TranslatePipe } from '@ngx-translate/core';
import { LayerShape, shapeSvgPath } from '../../../core/crop-shape';
import { customText, holderDef, stickerDef } from '../../../core/decor';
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
  untracked,
} from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { DividerInfo, LayoutNode, MIN_SIZE, SplitNode, parentOf, transposableCount, transposeGrid } from '../../../core/layout';
import { CellTransform, TextItem, slideHeight, sourceEl } from '../../../core/models';
import { previewDrawable } from '../../../core/frame-cache';
import { Drawable, layoutAtBase, layoutText, textWrapWidth, renderScene, sceneGeometry } from '../../../core/render';
import { polyToSvg } from '../../../core/shapes';
import { tr, shownText } from '../../../core/i18n';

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
  imports: [TranslatePipe],
  host: { '(pointerdown)': 'onBackgroundDown($event)' },
  templateUrl: './stage.html',
  styleUrl: './stage.scss',
})
export class Stage implements AfterViewInit, OnDestroy {
  readonly tr = tr;
  readonly shown = shownText;

  /** El nombre de una capa suelta, como en Capas («Pelota de béisbol», «Marco Polaroid», «Foto»). */
  stickerName(s: { kind?: string; decoId?: string; cut?: boolean; mediaId?: string; texts?: (string | null)[] | null }) {
    if (s.kind === 'deco') return customText(s.texts) ?? stickerDef(s.decoId!)?.label ?? tr('COMMON.STICKER');
    if (s.kind === 'holder') return holderDef(s.decoId!)?.label ?? tr('COMMON.FRAME');
    if (s.cut) return tr('COMMON.CUT_OUT_PHOTO');
    return tr(s.mediaId && this.store.mediaById(s.mediaId)?.kind === 'video' ? 'STAGE.VIDEO_ON_TOP' : 'STAGE.PHOTO_ON_TOP');
  }
  readonly store = inject(EditorStore);
  private host = inject(ElementRef<HTMLElement>);
  private canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private overlayRef = viewChild.required<ElementRef<HTMLDivElement>>('overlay');
  private videoHost = viewChild.required<ElementRef<HTMLDivElement>>('videoHost');

  /** Tamaño en CSS px del lienzo. */
  readonly w = signal(270);
  readonly h = signal(480);
  readonly k = computed(() => this.w() / this.store.base().w);
  /** Posiciones (en px) de los cortes entre diapositivas de un carrusel. */
  readonly cuts = computed(() => Array.from({ length: this.store.slides() - 1 }, (_, i) => (i + 1) * 1080 * this.k()));
  readonly dragLabel = signal<{ text: string; x: number; y: number } | null>(null);

  /** Guías de alineación visibles mientras se arrastra (en px del lienzo). */
  readonly guides = signal<{ v: number[]; h: number[]; dv?: number[]; dh?: number[] }>({ v: [], h: [] });
  /** Al girar, cuando queda recto (en horizontal o vertical): una cruz de puntos por su centro. */
  readonly rotGuide = signal<{ x: number; y: number } | null>(null);

  /** Zona que se ve en la cuadrícula del perfil (3:4, centrada en la primera diapositiva). */
  readonly gridCrop = computed(() => {
    if (!this.store.isPost()) return null;
    const k = this.k();
    const sw = 1080 * k;
    const sh = slideHeight(this.store.format()) * k;
    const w = Math.min(sw, (sh * 3) / 4);
    const h = Math.min(sh, (sw * 4) / 3);
    return { sw, sh, x: (sw - w) / 2, y: (sh - h) / 2, w, h, full: Math.abs(w - sw) < 1 && Math.abs(h - sh) < 1 };
  });

  /** Cajas de los textos (para tocarlos y moverlos). */
  readonly textBoxes = computed(() => {
    this.store.version();
    const k = this.k();
    const W = this.w();
    const H = this.h();
    return this.store.texts().filter((t) => !t.hidden).map((t) => {
      const L = layoutText(t, t.size * k, undefined, textWrapWidth(this.store.format()) * k);
      const x = t.x * W;
      const y = t.y * H;
      // Si el texto se sale por la derecha, los tiradores van a la izquierda (dentro del lienzo);
      // si además se sale por la izquierda, van dentro de la caja.
      const handles = x + L.w / 2 + 34 <= W ? 'right' : x - L.w / 2 - 34 >= 0 ? 'left' : 'inside';
      // Dentro de la caja, los tiradores se ponen donde el lienzo se ve (no fuera de él).
      const hx = Math.max(4, Math.min(L.w - 30, W - (x - L.w / 2) - 34));
      return { t, w: L.w, h: L.h, x, y, deg: (t.rotation * 180) / Math.PI, handles, hx };
    });
  });

  /** Puntos de imán del collage (en px de pantalla): líneas entre fotos y centros de cada foto. */
  readonly collageSnaps = computed(() => {
    const k = this.k();
    const xs = new Set<number>();
    const ys = new Set<number>();
    const cells = this.cells();
    for (const c of cells) {
      xs.add(Math.round(c.x + c.w / 2));
      ys.add(Math.round(c.y + c.h / 2));
    }
    for (const d of this.geometry().dividers) {
      if (d.dir === 'h') xs.add(Math.round(d.x * k));
      else ys.add(Math.round(d.y * k));
    }
    return { x: [...xs], y: [...ys] };
  });

  /** Cajas de las fotos libres de encima. */
  readonly stickerBoxes = computed(() => {
    this.store.version();
    const k = this.k();
    const W = this.w();
    const H = this.h();
    return (this.store.scene().stickers ?? []).map((s) => {
      const w = s.w * k;
      const el = s.el;
      const nw = el ? el.naturalWidth || (el as unknown as HTMLCanvasElement).width : 0;
      const nh = el ? el.naturalHeight || (el as unknown as HTMLCanvasElement).height : 0;
      const h = nw ? (w * nh) / nw : w;
      return { s, w, h, x: s.x * W, y: s.y * H, deg: (s.rotation * 180) / Math.PI };
    });
  });

  /** Arrastre para intercambiar celdas (tras mantener pulsado). */
  readonly swapDrag = signal<{ fromId: string; thumb: string; x: number; y: number; overId: string | null } | null>(null);
  private longPress: ReturnType<typeof setTimeout> | null = null;
  private lastTap: { id: string; t: number } | null = null;

  readonly geometry = computed(() => {
    this.store.version();
    // Con escenas, la que se está editando.
    const scene = this.store.editScene();
    return {
      cells: sceneGeometry(scene),
      items: scene.items.map((i) => i.id),
      dividers: scene.creative || scene.items.length < 2 ? [] : layoutAtBase(scene.layout, scene.style, scene.format).dividers,
    };
  });

  readonly cells = computed(() => {
    const k = this.k();
    const all = this.store.media();
    const g = this.geometry();
    // Hueco → foto según la escena que se edita.
    const media = g.items.map((id) => all.find((m) => m.id === id)!);
    return g.cells.map((c) => ({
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
    const free = this.store.freeDividers();
    const gap = this.store.editScene().style.gap;
    const out: { d: DividerInfo; x: number; y: number; len: number; seg: number }[] = [];
    for (const d of this.geometry().dividers) {
      const n = free ? transposableCount(d.node) : 0;
      if (!n) {
        out.push({ d, x: d.x * k, y: d.y * k, len: d.length * k, seg: -1 });
        continue;
      }
      // Modo «cada celda»: la línea se parte en un tramo por celda, y cada tramo se mueve solo.
      const sizes = (d.node.children[0] as SplitNode).sizes;
      const avail = d.length - gap * (n - 1);
      let pos = -d.length / 2;
      sizes.forEach((sz, j) => {
        const len = avail * sz;
        const mid = pos + len / 2;
        out.push({
          d,
          x: (d.dir === 'v' ? d.x + mid : d.x) * k,
          y: (d.dir === 'h' ? d.y + mid : d.y) * k,
          len: len * k * 0.9,
          seg: j,
        });
        pos += len + gap;
      });
    }
    return out;
  });

  private raf = 0;
  private ro?: ResizeObserver;
  private dirty = true;
  private pointers = new Map<number, Pt>();
  private gesture: Gesture | null = null;

  constructor() {
    effect(() => {
      // Otro formato (historia / post / diapositivas) → otro tamaño de lienzo.
      this.store.base();
      if (this.ro) queueMicrotask(() => this.fit());
    });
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

  /** Al cambiar el zoom se mantiene el centro de lo que se estaba viendo. */
  private zoomWatch = effect(() => {
    const z = this.store.viewZoom();
    untracked(() => {
      const host = this.host.nativeElement;
      if (!host.isConnected) return;
      const cx = (host.scrollLeft + host.clientWidth / 2) / Math.max(1, host.scrollWidth);
      const cy = (host.scrollTop + host.clientHeight / 2) / Math.max(1, host.scrollHeight);
      this.fit();
      requestAnimationFrame(() => {
        host.scrollLeft = cx * host.scrollWidth - host.clientWidth / 2;
        host.scrollTop = cy * host.scrollHeight - host.clientHeight / 2;
      });
      void z;
    });
  });

  // Fuera del lienzo: la rueda y los dos dedos hacen zoom de la vista; un dedo la desplaza.
  private bgPts = new Map<number, { x: number; y: number }>();
  private bgPinch: { d: number; z: number } | null = null;
  private onBgWheel = (e: WheelEvent) => {
    if ((e.target as HTMLElement).closest('.frame') && !e.ctrlKey) return;
    e.preventDefault();
    this.store.setViewZoom(this.store.viewZoom() * Math.exp(-e.deltaY * 0.0015));
  };
  /** Desplazar la vista: rueda pulsada, o Ctrl / espacio + arrastrar (también encima del lienzo). */
  readonly min = Math.min;
  /** Qué hueco de un marco hay bajo el dedo (si lo hay). */
  private pickHolderSlot(id: string, e: PointerEvent) {
    const s = this.store.stickers().find((x) => x.id === id);
    if (!s || s.kind !== 'holder') return;
    const hd = holderDef(s.decoId!);
    const el = e.currentTarget as HTMLElement | null;
    if (!hd || !el) return;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const bw = el.offsetWidth;
    const bh = el.offsetHeight;
    const a = -s.rotation;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    const u = (lx / bw + 0.5) * hd.w;
    const v = (ly / bh + 0.5) * hd.h;
    const holes = [hd.hole, ...(hd.holes ?? [])];
    const i = holes.findIndex((h) => u >= h.x && u <= h.x + h.w && v >= h.y && v <= h.y + h.h);
    if (i >= 0) this.store.holderSlot.set(i);
  }
  /** Los botones de un vídeo, por encima de la barra de «Enviar mensaje» cuando se ve la interfaz de Instagram. */
  badgeTop(c: { y: number; h: number }) {
    const top = c.y + c.h - 6;
    if (!this.store.igOverlay() || this.store.isPost()) return top;
    return Math.max(c.y + 30, Math.min(top, this.h() - this.w() * 0.25));
  }
  private space = false;
  private onKeyPan = (e: KeyboardEvent) => {
    // Escape cierra el menú contextual (antes que cualquier otra cosa que use Escape).
    if (e.type === 'keydown' && e.key === 'Escape' && this.menu()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.menu.set(null);
      return;
    }
    if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
    this.space = e.type === 'keydown';
    // Espacio sigue pulsando botones (y demás controles): solo se lo queda la vista sin nada enfocado.
    const t = e.target as HTMLElement;
    const onControl = !!t.closest?.('button, a, select, [role=button], [role=radio], [role=checkbox], [role=switch], [role=tab], [role=slider], [role=option], [tabindex]');
    if (this.space && !onControl) e.preventDefault();
  };
  private onPanDown = (e: PointerEvent) => {
    const pan = e.button === 1 || (e.button === 0 && (e.ctrlKey || this.space) && this.store.viewZoom() > 1);
    if (!pan) return;
    e.preventDefault();
    e.stopPropagation();
    const host = this.host.nativeElement;
    let last = { x: e.clientX, y: e.clientY };
    host.style.cursor = 'grabbing';
    const move = (ev: PointerEvent) => {
      host.scrollLeft -= ev.clientX - last.x;
      host.scrollTop -= ev.clientY - last.y;
      last = { x: ev.clientX, y: ev.clientY };
    };
    const up = () => {
      host.style.cursor = '';
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
  };

  private onBgDown = (e: PointerEvent) => {
    // Solo con el dedo (el ratón usa la rueda pulsada o Ctrl); y nunca sobre los menús,
    // que si no se quedan sin el clic.
    if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.frame, .ctx-menu, .ctx-backdrop, button')) return;
    this.bgPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (this.bgPts.size === 2) {
      const [a, b] = [...this.bgPts.values()];
      this.bgPinch = { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, z: this.store.viewZoom() };
    }
  };
  private onBgMove = (e: PointerEvent) => {
    const prev = this.bgPts.get(e.pointerId);
    if (!prev) return;
    this.bgPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.bgPinch && this.bgPts.size >= 2) {
      const [a, b] = [...this.bgPts.values()];
      this.store.setViewZoom((this.bgPinch.z * Math.hypot(b.x - a.x, b.y - a.y)) / this.bgPinch.d);
    } else if (this.bgPts.size === 1 && this.store.viewZoom() > 1) {
      const host = this.host.nativeElement;
      host.scrollLeft -= e.clientX - prev.x;
      host.scrollTop -= e.clientY - prev.y;
    }
  };
  private onBgUp = (e: PointerEvent) => {
    this.bgPts.delete(e.pointerId);
    if (this.bgPts.size < 2) this.bgPinch = null;
  };

  ngAfterViewInit() {
    const host = this.host.nativeElement;
    host.addEventListener('wheel', this.onBgWheel, { passive: false });
    host.addEventListener('pointerdown', this.onPanDown, true);
    host.addEventListener('auxclick', (e: MouseEvent) => e.button === 1 && e.preventDefault());
    host.addEventListener('mousedown', (e: MouseEvent) => e.button === 1 && e.preventDefault());
    window.addEventListener('keydown', this.onKeyPan);
    window.addEventListener('keyup', this.onKeyPan);
    host.addEventListener('pointerdown', this.onBgDown);
    host.addEventListener('pointermove', this.onBgMove);
    host.addEventListener('pointerup', this.onBgUp);
    host.addEventListener('pointercancel', this.onBgUp);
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
    window.removeEventListener('keydown', this.onKeyPan);
    window.removeEventListener('keyup', this.onKeyPan);
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
  }

  shapeD(shape: LayerShape | undefined, w: number, h: number) {
    return shapeSvgPath(shape, w, h);
  }

  private fit() {
    const host = this.host.nativeElement;
    const B = this.store.base();
    // Tamaño visible (sin barras de scroll) y, encima, el zoom de la vista.
    // (Sin los rellenos: en el móvil hay un hueco arriba para el botón redondo.)
    const cs = getComputedStyle(host);
    const ih = host.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
    const iw = host.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    let h = ih;
    let w = (h * B.w) / B.h;
    if (w > iw) {
      w = iw;
      h = (w * B.h) / B.w;
    }
    const z = this.store.viewZoom();
    w *= z;
    h *= z;
    this.w.set(Math.floor(w));
    this.h.set(Math.floor(h));
    const cv = this.canvasRef().nativeElement;
    // Vista previa: hasta 2x de densidad (más no se aprecia y cuesta mucho en el móvil).
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.min(B.w, Math.round(Math.floor(w) * dpr));
    const ph = Math.round((pw * B.h) / B.w);
    // También si solo cambia la altura (p. ej. de 3:4 a 4:5 con el mismo ancho): si no, el lienzo
    // se queda con la proporción vieja y las fotos no casan con sus huecos.
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
      // Se pinta en el acto: cambiar el tamaño borra el lienzo y, si no, parpadea.
      this.draw();
    }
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
    for (const m of this.store.renderMedia()) drawables.set(m.id, previewDrawable(m.id, sourceEl(m)));
    renderScene(ctx, cv.width, cv.height, this.store.scene(), drawables, true, this.store.now());
  }

  // -------------------------------------------------------------------------
  // Gestos sobre las celdas: 1 dedo = mover, 2 dedos = zoom + giro, toque = opciones
  // -------------------------------------------------------------------------

  /** Tocar fuera de las fotos (fondo o huecos) quita la selección. */
  onBackgroundDown(e: PointerEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.cell, .divider')) return;
    if (this.pointers.size || this.tg) return;
    this.store.selectedId.set(null);
    this.store.selectedTextId.set(null);
    this.store.selectedStickerId.set(null);
  }

  /** Texto o foto libre con la que se está trabajando: mientras exista, todos los dedos van a ella. */
  private activeLayer(): { kind: 'text' | 'sticker'; id: string } | null {
    if (this.tg) return { kind: this.tg.kind, id: this.tg.id };
    const t = this.store.selectedTextId();
    if (t) return { kind: 'text', id: t };
    const s = this.store.selectedStickerId();
    // Un marco metido en el collage se mueve como una celda, no como capa suelta.
    if (s && !this.store.stickers().find((x) => x.id === s)?.cell) return { kind: 'sticker', id: s };
    return null;
  }

  /** Hay algo de encima elegido: las celdas y los separadores no responden. */
  readonly layerActive = computed(() => !!this.store.selectedTextId() || !!this.store.selectedStickerId());

  onPointerDown(e: PointerEvent) {
    // El botón derecho es para el menú contextual, no para mover.
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const layer = this.gesture ? null : this.activeLayer();
    if (layer) {
      // Con un texto o una foto elegida, cualquier dedo en el lienzo la mueve, la amplía o la gira.
      this.onTextDown(e, layer.id, layer.kind, true);
      return;
    }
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
      this.startLongPress(m.id, e.clientX, e.clientY, e.pointerType);
    } else {
      this.cancelLongPress();
    }
    this.rebase();
    e.preventDefault();
  }

  private startLongPress(id: string, x: number, y: number, pointerType = 'touch') {
    this.cancelLongPress();
    this.longPress = setTimeout(() => {
      this.longPress = null;
      const g = this.gesture;
      if (!g || g.moved || this.pointers.size !== 1) return;
      const m = this.store.media().find((x) => x.id === id);
      if (!m) return;
      // Deshace cualquier micro-movimiento.
      this.store.applyTransform(m, g.base);
      navigator.vibrate?.(15);
      if (pointerType === 'mouse') {
        // Con el ratón el menú es el clic derecho: mantener pulsado es solo para intercambiar.
        if (this.store.media().length > 1) this.swapDrag.set({ fromId: id, thumb: m.thumb, x, y, overId: null });
        return;
      }
      // Con el dedo, como en el móvil: sale el menú, y si se arrastra, se cierra y se lleva la foto.
      this.openMenuAt(x, y, document.elementFromPoint(x, y) as HTMLElement | null, true);
      this.pressArm = this.store.media().length > 1 ? { id, thumb: m.thumb, x, y } : null;
      this.pressHeld = true;
      this.pressMenuAt = performance.now();
    }, 420);
  }

  /** Toque largo con el menú abierto: si el dedo se mueve, se cierra y empieza el intercambio. */
  private pressArm: { id: string; thumb: string; x: number; y: number } | null = null;
  /** El dedo del toque largo sigue puesto (menú abierto, sin arrastrar todavía). */
  private pressHeld = false;
  /** Cuándo se abrió el menú por un toque largo (el navegador manda luego su propio «contextmenu»). */
  private pressMenuAt = 0;

  private cancelLongPress() {
    if (this.longPress) clearTimeout(this.longPress);
    this.longPress = null;
  }

  private cellIdAt(x: number, y: number): string | null {
    // La primera celda bajo el dedo, aunque encima haya una insignia (sonido, vídeo) u otra cosa.
    for (const el of document.elementsFromPoint(x, y) as HTMLElement[]) {
      const id = el.closest<HTMLElement>('.cell')?.dataset['id'];
      if (id) return id;
    }
    return null;
  }

  private rebase() {
    const g = this.gesture;
    if (!g) return;
    const m = this.store.media().find((x) => x.id === g.mediaId);
    if (m) g.base = this.store.currentTransform(m);
    g.basePts = new Map([...this.pointers].map(([k, v]) => [k, { ...v }]));
  }

  onPointerMove(e: PointerEvent) {
    if (this.tg?.pts.has(e.pointerId)) return this.onTextMove(e);
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const arm = this.pressArm;
    if (arm && Math.hypot(e.clientX - arm.x, e.clientY - arm.y) > 10) {
      this.pressArm = null;
      this.pressHeld = false;
      this.menu.set(null);
      this.swapDrag.set({ fromId: arm.id, thumb: arm.thumb, x: e.clientX, y: e.clientY, overId: null });
    }
    // Menú abierto por el toque largo y sin foto que arrastrar: el dedo no mueve nada.
    if (this.pressHeld) return;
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
      // Imán al centro de la celda, con guía.
      let nx = g.base.x + dx / g.cellW;
      let ny = g.base.y + dy / g.cellH;
      const cell = this.cells().find((c) => c.id === m.id);
      const v: number[] = [];
      const hh: number[] = [];
      if (Math.abs(nx) < 0.02) {
        nx = 0;
        if (cell) v.push(cell.x + cell.w / 2);
      }
      if (Math.abs(ny) < 0.02) {
        ny = 0;
        if (cell) hh.push(cell.y + cell.h / 2);
      }
      this.guides.set({ v, h: hh });
      this.store.applyTransform(m, { ...g.base, x: nx, y: ny });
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
      const rot = snapAngle(g.base.rotation + (ang - ang0));
      const cellR = this.cells().find((c) => c.id === m.id);
      this.rotGuide.set(isLevel(rot) && cellR ? { x: cellR.x + cellR.w / 2, y: cellR.y + cellR.h / 2 } : null);
      this.store.applyTransform(m, {
        scale: clamp(g.base.scale * (d / d0), 0.2, 12),
        rotation: rot,
        x: g.base.x + (mid.x - mid0.x) / g.cellW,
        y: g.base.y + (mid.y - mid0.y) / g.cellH,
      });
    }
  }

  onPointerUp(e: PointerEvent) {
    if (this.tg?.pts.has(e.pointerId)) return this.onTextUp(e);
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.pressHeld) {
      // Se soltó sin arrastrar: el menú se queda abierto.
      this.pressArm = null;
      this.pressHeld = false;
      if (this.pointers.size === 0) this.gesture = null;
      this.cancelLongPress();
      return;
    }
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
      this.guides.set({ v: [], h: [] });
      this.rotGuide.set(null);
      if (!g.moved && performance.now() - g.t0 < 400) {
        this.store.select(g.mediaId);
        // Doble toque en la misma foto: rellenar / encajar.
        const now = performance.now();
        const last = this.lastTap;
        if (last && last.id === g.mediaId && now - last.t < 320) {
          this.store.toggleFill(g.mediaId);
          this.lastTap = null;
        } else {
          this.lastTap = { id: g.mediaId, t: now };
        }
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
  // Textos: tocar para elegir, arrastrar para mover, pellizcar para tamaño y giro
  // -------------------------------------------------------------------------

  private tg: { id: string; kind: 'text' | 'sticker'; base: { x: number; y: number; size: number; rotation: number }; outside: boolean; pts: Map<number, Pt>; basePts: Map<number, Pt>; moved: boolean; t0: number } | null = null;

  /** Posición, tamaño y giro de un texto o una foto libre (el tamaño de la foto es su ancho). */
  private layerOf(kind: 'text' | 'sticker', id: string) {
    if (kind === 'text') {
      const t = this.store.texts().find((x) => x.id === id);
      return t ? { x: t.x, y: t.y, size: t.size, rotation: t.rotation } : null;
    }
    const s = this.store.stickers().find((x) => x.id === id);
    return s ? { x: s.x, y: s.y, size: s.w, rotation: s.rotation } : null;
  }

  private setLayer(kind: 'text' | 'sticker', id: string, p: { x?: number; y?: number; size?: number; rotation?: number }) {
    if (kind === 'text') this.store.updateText(id, p);
    else {
      const { size, ...rest } = p;
      this.store.updateSticker(id, size != null ? { ...rest, w: size } : rest);
    }
  }

  onTextDown(e: PointerEvent, id: string, kind: 'text' | 'sticker' = 'text', outside = false) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Si se está moviendo una foto de una celda, este dedo es para esa foto.
    if (this.gesture) return;
    // Si ya hay dedos sobre otra capa, este dedo se suma a esa.
    if (this.tg && this.tg.id !== id) {
      id = this.tg.id;
      kind = this.tg.kind;
    }
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const t = this.layerOf(kind, id);
    if (!t) return;
    if (!this.tg || this.tg.id !== id) {
      this.tg = { id, kind, base: { ...t }, pts: new Map(), basePts: new Map(), moved: false, t0: performance.now(), outside };
    }
    this.tg.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.tg.base = { ...t };
    this.tg.basePts = new Map([...this.tg.pts].map(([k, v]) => [k, { ...v }]));
  }

  onTextMove(e: PointerEvent) {
    const g = this.tg;
    if (!g || !g.pts.has(e.pointerId)) return;
    g.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ids = [...g.basePts.keys()].filter((i) => g.pts.has(i));
    const W = this.w();
    const H = this.h();
    if (ids.length === 1) {
      const p0 = g.basePts.get(ids[0])!;
      const p = g.pts.get(ids[0])!;
      const dx = p.x - p0.x;
      const dy = p.y - p0.y;
      if (!g.moved && Math.hypot(dx, dy) < 5) return;
      g.moved = true;
      let x = g.base.x + dx / W;
      let y = g.base.y + dy / H;
      // Imán al centro del lienzo y de cada diapositiva.
      const n = this.store.slides();
      const centersX = n > 1 ? [...Array.from({ length: n }, (_, i) => (i + 0.5) / n), 0.5] : [0.5];
      const v: number[] = [];
      const hh: number[] = [];
      for (const c of centersX) {
        if (Math.abs(x - c) * W < 6) {
          x = c;
          v.push(c * W);
          break;
        }
      }
      if (Math.abs(y - 0.5) * H < 6) {
        y = 0.5;
        hh.push(H / 2);
      }
      // Imán a las líneas del collage y al centro de cada foto (guías discontinuas).
      const dv: number[] = [];
      const dh: number[] = [];
      if (!v.length) {
        const sx = this.collageSnaps().x;
        let best = 7;
        let hit = -1;
        for (const c of sx) if (Math.abs(x * W - c) < best) (best = Math.abs(x * W - c)), (hit = c);
        if (hit >= 0) {
          x = hit / W;
          dv.push(hit);
        }
      }
      if (!hh.length) {
        const sy = this.collageSnaps().y;
        let best = 7;
        let hit = -1;
        for (const c of sy) if (Math.abs(y * H - c) < best) (best = Math.abs(y * H - c)), (hit = c);
        if (hit >= 0) {
          y = hit / H;
          dh.push(hit);
        }
      }
      this.guides.set({ v, h: hh, dv, dh });
      this.setLayer(g.kind, g.id, { x, y });
    } else if (ids.length >= 2) {
      const a0 = g.basePts.get(ids[0])!;
      const b0 = g.basePts.get(ids[1])!;
      const a = g.pts.get(ids[0])!;
      const b = g.pts.get(ids[1])!;
      const d0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const ang0 = Math.atan2(b0.y - a0.y, b0.x - a0.x);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mid0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 };
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g.moved = true;
      const rot = snapAngle(g.base.rotation + (ang - ang0));
      const nx = g.base.x + (mid.x - mid0.x) / W;
      const ny = g.base.y + (mid.y - mid0.y) / H;
      this.rotGuide.set(isLevel(rot) ? { x: nx * W, y: ny * H } : null);
      this.setLayer(g.kind, g.id, {
        size: clamp(g.base.size * (d / d0), g.kind === 'text' ? 16 : 60, g.kind === 'text' ? 900 : 4000),
        rotation: rot,
        x: nx,
        y: ny,
      });
    }
  }

  onTextUp(e: PointerEvent) {
    const g = this.tg;
    if (!g || !g.pts.has(e.pointerId)) return;
    g.pts.delete(e.pointerId);
    if (g.pts.size === 0) {
      if (g.outside && !g.moved) {
        // Un toque fuera de lo elegido lo suelta (y deja volver a tocar las fotos).
        this.store.selectedTextId.set(null);
        this.store.selectedStickerId.set(null);
      } else if (g.kind === 'sticker') {
        this.store.selectSticker(g.id);
        // En un marco con huecos, tocar un hueco lo elige (para poner ahí la foto siguiente).
        if (!g.moved) this.pickHolderSlot(g.id, e);
      } else {
        // Tocar otra vez el texto elegido lleva a su campo para escribir.
        if (!g.moved && this.store.selectedTextId() === g.id) this.store.revealText.update((v) => v + 1);
        this.store.selectText(g.id);
      }
      this.guides.set({ v: [], h: [] });
      this.rotGuide.set(null);
      this.tg = null;
    } else {
      const t = this.layerOf(g.kind, g.id);
      if (t) g.base = { ...t };
      g.basePts = new Map([...g.pts].map(([k, v]) => [k, { ...v }]));
    }
  }

  // -------------------------------------------------------------------------
  // Menú contextual (clic derecho): acciones rápidas sobre lo que hay debajo del ratón
  // -------------------------------------------------------------------------

  readonly menu = signal<{ x: number; y: number; items: MenuItem[] } | null>(null);

  onContext(e: MouseEvent) {
    e.preventDefault();
    // Con el dedo el toque largo ya lo lleva el lienzo (menú + arrastrar): el «contextmenu»
    // que manda después el navegador no debe abrir otro ni cortar el arrastre.
    if (this.pointers.size || this.pressArm || this.swapDrag() || performance.now() - this.pressMenuAt < 1500) return;
    this.openMenuAt(e.clientX, e.clientY, e.target as HTMLElement);
  }

  /** Clic derecho fuera del menú: lo cierra. El «contextmenu» del propio toque largo no cuenta. */
  onBackdropContext(e: MouseEvent) {
    e.preventDefault();
    if (this.pressHeld || this.swapDrag() || performance.now() - this.pressMenuAt < 1500) return;
    this.menu.set(null);
  }

  private openMenuAt(x: number, y: number, target: HTMLElement | null, finger = false) {
    // Lo que hay debajo (aunque otro elemento tenga capturado el puntero).
    const under = document.elementsFromPoint(x, y) as HTMLElement[];
    const t = under.find((el) => el.closest('.txt') || el.closest('.cell')) ?? target;
    if (!t) return this.menu.set(null);
    const items: MenuItem[] = [];
    const st = this.store;
    const layerEl = t.closest<HTMLElement>('.txt');
    if (layerEl) {
      const isStk = layerEl.classList.contains('stk');
      const boxes = isStk ? this.stickerBoxes() : this.textBoxes();
      const idx = [...(layerEl.parentElement?.querySelectorAll(isStk ? '.txt.stk' : '.txt:not(.stk)') ?? [])].indexOf(layerEl);
      const b = boxes[idx] as { s?: { id: string; kind?: string }; t?: { id: string } } | undefined;
      if (isStk && b?.s) {
        const id = b.s.id;
        const s = st.stickers().find((x) => x.id === id);
        st.selectSticker(id);
        items.push(
          { label: tr('STAGE.BRING_TO_FRONT'), icon: 'bi-front', run: () => st.stickerToEdge(id, true) },
          { label: tr('COMMON.FORWARD'), icon: 'bi-chevron-up', run: () => st.reorderSticker(id, 1) },
          { label: tr('COMMON.BACKWARD'), icon: 'bi-chevron-down', run: () => st.reorderSticker(id, -1) },
          { label: tr('STAGE.SEND_TO_BACK'), icon: 'bi-back', run: () => st.stickerToEdge(id, false) },
          { sep: true },
          { label: tr('COMMON.DUPLICATE'), icon: 'bi-copy', run: () => st.duplicateSticker(id) },
        );
        if (!s?.kind || s.kind === 'photo') {
          items.push(
            { label: tr('STAGE.CROP'), icon: 'bi-crop', run: () => st.request('crop', id) },
            { label: tr('STAGE.REMOVE_BACKGROUND'), icon: 'bi-scissors', run: () => st.request('cut', id) },
          );
        }
        items.push({ label: tr('STAGE.RESET_ROTATION'), icon: 'bi-arrow-counterclockwise', run: () => st.updateSticker(id, { rotation: 0 }) });
        items.push({ sep: true }, { label: tr('COMMON.REMOVE'), icon: 'bi-trash3', danger: true, run: () => st.removeSticker(id) });
      } else if (b?.t) {
        const id = b.t.id;
        st.selectText(id);
        items.push(
          { label: tr('STAGE.BRING_TO_FRONT'), icon: 'bi-front', run: () => st.textToEdge(id, true) },
          { label: tr('COMMON.FORWARD'), icon: 'bi-chevron-up', run: () => st.reorderText(id, 1) },
          { label: tr('COMMON.BACKWARD'), icon: 'bi-chevron-down', run: () => st.reorderText(id, -1) },
          { label: tr('STAGE.SEND_TO_BACK'), icon: 'bi-back', run: () => st.textToEdge(id, false) },
          { sep: true },
          { label: tr('COMMON.DUPLICATE'), icon: 'bi-copy', run: () => st.duplicateText(id) },
          { label: tr('STAGE.RESET_ROTATION'), icon: 'bi-arrow-counterclockwise', run: () => st.updateText(id, { rotation: 0 }) },
          { sep: true },
          { label: tr('COMMON.REMOVE'), icon: 'bi-trash3', danger: true, run: () => st.removeText(id) },
        );
      }
    } else {
      const cellEl = t.closest<HTMLElement>('.cell');
      const id = cellEl?.dataset['id'];
      const m = id ? st.media().find((x) => x.id === id) : undefined;
      if (m) {
        st.select(m.id);
        if (m.kind === 'image' && !m.frameOf) {
          items.push(
            { label: tr('STAGE.REMOVE_BACKGROUND'), icon: 'bi-scissors', run: () => st.request('cut', m.id) },
            { label: tr('COMMON.PUT_ON_TOP_CUT_OUT'), icon: 'bi-layers', run: () => st.request('cut', 'top:' + m.id) },
          );
        }
        items.push(
          { label: m.smart === true ? tr('STAGE.REMOVE_AUTO_FRAMING') : tr(m.kind === 'video' ? 'COMMON.FRAME_THIS_ONE_2' : 'COMMON.FRAME_THIS_ONE'), icon: 'bi-magic', run: () => st.setSmart(m.id, m.smart !== true) },
          { label: tr('STAGE.FIT_FILL'), icon: 'bi-arrows-angle-expand', run: () => st.toggleFill(m.id) },
          { label: tr('COMMON.ROTATE_90'), icon: 'bi-arrow-clockwise', run: () => st.rotate90(m.id) },
          { sep: true },
          { label: tr('COMMON.REMOVE_FROM_COLLAGE'), icon: 'bi-trash3', danger: true, run: () => st.removeMedia(m.id) },
        );
      }
    }
    if (!items.length) return this.menu.set(null);
    // Que no se salga de la pantalla.
    const w = 230;
    const h = items.length * 34;
    let mx = x;
    let my = y;
    if (finger) {
      // Que el dedo no tape el menú ni caiga encima de una opción al soltar: debajo, o arriba si no cabe.
      mx = x - w / 2;
      my = y + 32 + h <= innerHeight - 8 ? y + 32 : y - 32 - h;
    }
    this.menu.set({ x: Math.max(8, Math.min(mx, innerWidth - w - 8)), y: Math.max(8, Math.min(my, innerHeight - h - 8)), items });
  }

  /** Asa de girar (en la esquina de lo elegido): arrastrarla gira alrededor del centro. */
  onRotDown(e: PointerEvent, id: string, kind: 'text' | 'sticker') {
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const box = handle.parentElement!.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const t = this.layerOf(kind, id);
    if (!t) return;
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    const r0 = t.rotation;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      let r = r0 + (a - a0);
      // Con Mayús, de 15 en 15 grados.
      if (ev.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12);
      else r = snapAngle(r);
      // Recto: cruz de puntos por el centro (en el sistema de coordenadas de las guías).
      const host = (handle.parentElement!.offsetParent as HTMLElement | null)?.getBoundingClientRect();
      this.rotGuide.set(isLevel(r) && host ? { x: cx - host.left, y: cy - host.top } : null);
      this.setLayer(kind, id, { rotation: r });
      this.dragLabel.set({ text: `${Math.round(((((r * 180) / Math.PI) % 360) + 540) % 360 - 180)}°`, x: ev.clientX, y: ev.clientY });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      this.dragLabel.set(null);
      this.rotGuide.set(null);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  /** Tirador de la esquina: arrastrar hacia fuera agranda y hacia dentro achica. */
  onGrowDown(e: PointerEvent, id: string, kind: 'text' | 'sticker') {
    e.stopPropagation();
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    const box = handle.parentElement!.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const t = this.layerOf(kind, id);
    if (!t) return;
    const d0 = Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy));
    const s0 = t.size;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const k = Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0;
      const size = clamp(s0 * k, kind === 'text' ? 16 : 60, kind === 'text' ? 900 : 4000);
      this.setLayer(kind, id, { size });
      this.dragLabel.set({ text: fmtPct((size / s0) * 100), x: ev.clientX, y: ev.clientY });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      this.dragLabel.set(null);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  onTextWheel(e: WheelEvent, id: string, kind: 'text' | 'sticker' = 'text') {
    e.preventDefault();
    e.stopPropagation();
    const t = this.layerOf(kind, id);
    if (!t) return;
    if (e.shiftKey || e.altKey) this.setLayer(kind, id, { rotation: snapAngle(t.rotation + e.deltaY * 0.003) });
    else this.setLayer(kind, id, { size: clamp(t.size * Math.exp(-e.deltaY * 0.0015), kind === 'text' ? 16 : 60, kind === 'text' ? 900 : 4000) });
  }

  // -------------------------------------------------------------------------
  // Separadores arrastrables
  // -------------------------------------------------------------------------

  private divDrag: { info: DividerInfo; start: Pt; sizes: number[]; linked: SplitNode[] } | null = null;

  onDividerDown(e: PointerEvent, info: DividerInfo, seg = -1) {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (seg >= 0 && transposableCount(info.node)) {
      // Se gira la rejilla (mismo aspecto) y se mueve solo el tramo de esa celda.
      const idx = info.index;
      transposeGrid(info.node);
      const col = info.node.children[seg] as SplitNode;
      info = { ...info, node: col, index: idx };
    }
    // Barra entera (por defecto): si la línea forma parte de una rejilla alineada, se mueven
    // a la vez las de todas sus filas (o columnas).
    let linked: SplitNode[] = [];
    if (seg < 0 && !this.store.freeDividers()) {
      const parent = parentOf(this.store.editScene().layout, info.node);
      if (parent && transposableCount(parent)) linked = (parent.children as SplitNode[]).filter((c) => c !== info.node);
    }
    this.divDrag = { info, start: { x: e.clientX, y: e.clientY }, sizes: [...info.node.sizes], linked };
    this.store.holdHistory(true);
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
    for (const l of dd.linked) l.sizes = [...info.node.sizes];
    const pct = Math.round((a / pair) * 100);
    this.dragLabel.set({ text: `${fmtPct(pct)} · ${fmtPct(100 - pct)}`, x: e.clientX, y: e.clientY });
    this.store.touch();
  }

  /** Doble clic en una línea: vuelve a las medidas del diseño elegido. */
  onDividerReset(info: DividerInfo) {
    const root = this.store.editScene().layout;
    const preset = this.store.presets().find((p) => p.id === this.store.presetId());
    // Camino hasta el nodo (índices de hijos) para buscar el mismo nodo en el diseño original.
    const path: number[] = [];
    const find = (n: LayoutNode): boolean => {
      if (n === info.node) return true;
      if (n.kind === 'leaf') return false;
      for (let i = 0; i < n.children.length; i++) {
        path.push(i);
        if (find(n.children[i])) return true;
        path.pop();
      }
      return false;
    };
    if (!find(root)) return;
    let ref: LayoutNode | undefined = preset?.node;
    for (const i of path) ref = ref && ref.kind === 'split' ? ref.children[i] : undefined;
    const same = ref && ref.kind === 'split' && ref.dir === info.node.dir && ref.children.length === info.node.children.length;
    const sizes = same ? [...(ref as SplitNode).sizes] : info.node.children.map(() => 1 / info.node.children.length);
    // Si la línea va unida a otras (rejilla alineada), también vuelven.
    const parent = this.store.freeDividers() ? null : parentOf(root, info.node);
    const linked = parent && transposableCount(parent) ? (parent.children as SplitNode[]) : [info.node];
    for (const c of linked) c.sizes = [...sizes];
    this.dragLabel.set(null);
    this.store.touch();
  }

  onDividerUp() {
    if (this.divDrag) this.store.holdHistory(false);
    this.divDrag = null;
    this.dragLabel.set(null);
  }

  /** Nombre de cada celda para el lector de pantalla: «Foto 2 de 4». */
  cellLabel(c: { id: string; kind?: string }, i: number) {
    const n = this.cells().length;
    const what = c.kind === 'video' ? tr('COMMON.VIDEO') : tr('COMMON.PHOTO_2');
    return `${what} ${i + 1} ${tr('STAGE.OF')} ${n}`;
  }

  /** Teclado en una celda: Intro o Espacio la elige; Alt + flechas la cambia de sitio con la de al lado. */
  onCellKey(e: KeyboardEvent, c: { id: string }, i: number) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.store.select(c.id);
      return;
    }
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const list = this.cells();
      const j = i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= list.length) return;
      this.store.swap(c.id, list[j].id);
      // El foco sigue a la foto movida.
      setTimeout(() => (this.host.nativeElement.querySelector(`.cell[data-id="${c.id}"]`) as HTMLElement | null)?.focus());
    }
  }

  /** Posición de la línea dentro de su par de celdas, en %. */
  dividerPct(info: DividerInfo) {
    const s = info.node.sizes;
    const pair = s[info.index] + s[info.index + 1];
    return pair ? Math.round((s[info.index] / pair) * 100) : 50;
  }

  /** Teclado: con las flechas se mueve la línea (Mayús: pasos más grandes); Inicio vuelve al diseño. */
  onDividerKey(e: KeyboardEvent, info: DividerInfo) {
    const back = info.dir === 'h' ? 'ArrowLeft' : 'ArrowUp';
    const fwd = info.dir === 'h' ? 'ArrowRight' : 'ArrowDown';
    if (e.key === 'Home') {
      e.preventDefault();
      return this.onDividerReset(info);
    }
    if (e.key !== back && e.key !== fwd) return;
    e.preventDefault();
    const i = info.index;
    const s = info.node.sizes;
    // Las líneas unidas (rejilla alineada) se miran antes de mover: después ya no coinciden.
    let linked: SplitNode[] = [];
    if (!this.store.freeDividers()) {
      const parent = parentOf(this.store.editScene().layout, info.node);
      if (parent && transposableCount(parent)) linked = parent.children as SplitNode[];
    }
    const pair = s[i] + s[i + 1];
    const step = (e.shiftKey ? 0.1 : 0.02) * pair * (e.key === fwd ? 1 : -1);
    const a = clamp(s[i] + step, MIN_SIZE, pair - MIN_SIZE);
    s[i] = a;
    s[i + 1] = pair - a;
    for (const c of linked) if (c !== info.node) c.sizes = [...s];
    this.store.touch();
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

/** Si un giro está justo en horizontal o vertical (0°, 90°, 180°, 270°). */
function isLevel(r: number) {
  const q = Math.PI / 2;
  return Math.abs(r - Math.round(r / q) * q) < 1e-6;
}

interface MenuItem {
  label?: string;
  icon?: string;
  danger?: boolean;
  sep?: boolean;
  run?: () => void;
}
