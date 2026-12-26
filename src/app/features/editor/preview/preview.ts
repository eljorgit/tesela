import { TranslatePipe } from '@ngx-translate/core';
import { AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { tr } from '../../../core/i18n';
import { previewDrawable } from '../../../core/frame-cache';
import { sourceEl } from '../../../core/models';
import { Drawable, renderScene } from '../../../core/render';

/** Lo que dura en la vista previa una historia de solo fotos (como en Instagram). */
const PHOTO_SECONDS = 5;

/** Vista previa a pantalla completa, sin barras ni controles de edición: tal cual se exporta. */
@Component({
  selector: 'app-preview',
  imports: [TranslatePipe],
  template: `
    <div
      class="wrap"
      #wrap
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="'PREVIEW.PREVIEW' | translate"
      (pointerdown)="onDown($event)"
      (pointermove)="onMove($event)"
      (pointerup)="onUp($event)"
      (pointercancel)="onCancel($event)"
      (contextmenu)="$event.preventDefault()"
    >
      <!-- En un post deslizable solo se ve una diapositiva: el lienzo entero se mueve por debajo. -->
      <div class="viewport" [class.clip]="swipe()" [style.width.px]="swipe() ? w() / store.slides() : w()" [style.height.px]="h()">
        <canvas
          #cv
          [style.width.px]="w()"
          [style.height.px]="h()"
          [style.transform]="canvasTransform()"
          [class.snap]="!pinching() && !dragging()"
        ></canvas>
      </div>

      @if (!store.isPost()) {
        <!-- Una barra por historia, como en Instagram -->
        <div class="bars" [style.width.px]="w()">
          @for (b of bars(); track $index) {
            <span><i [style.width.%]="b"></i></span>
          }
        </div>
      } @else {
        @if (store.slides() > 1) {
          <div class="modes" (pointerdown)="$event.stopPropagation()">
            <button [class.active]="mode() === 'swipe'" [attr.aria-pressed]="mode() === 'swipe'" (click)="setMode('swipe')"><i class="bi bi-phone"></i> {{ 'PREVIEW.SWIPE' | translate }}</button>
            <button [class.active]="mode() === 'pano'" [attr.aria-pressed]="mode() === 'pano'" (click)="setMode('pano')"><i class="bi bi-arrows-angle-expand"></i> {{ 'PREVIEW.PANORAMA' | translate }}</button>
          </div>
        }
        @if (swipe()) {
          <div class="dots" role="group" [attr.aria-label]="'COMMON.SLIDES' | translate">
            @for (d of slideList(); track $index) {
              <button
                type="button"
                class="dot"
                [class.on]="$index === slide()"
                [attr.aria-current]="$index === slide() ? 'true' : null"
                [attr.aria-label]="tr('PREVIEW.SLIDE_OF', { p1: '' + ($index + 1), p2: '' + slideList().length })"
               
                (click)="slide.set($index)"
              ><i [class.on]="$index === slide()"></i></button>
            }
          </div>
          <span class="sr-only" aria-live="polite">{{ tr('PREVIEW.SLIDE_OF', { p1: '' + (slide() + 1), p2: '' + slideList().length }) }}</span>
        }
        @if (store.stories().length > 1) {
          <div class="post-n">{{ store.current() + 1 }} / {{ store.stories().length }}</div>
        }
      }

      @if (finished()) {
        <button class="replay" (pointerdown)="$event.stopPropagation()" (click)="restart()" [attr.aria-label]="'PREVIEW.WATCH_AGAIN' | translate">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      } @else if (held()) {
        <div class="paused"><i class="bi bi-pause-fill"></i></div>
      }

      <button class="close" (pointerdown)="$event.stopPropagation()" (click)="close()" [attr.aria-label]="'PREVIEW.CLOSE_PREVIEW' | translate">
        <i class="bi bi-x-lg"></i>
      </button>
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 1000;
      background: #000;
    }
    .wrap {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: env(safe-area-inset-top) 0 env(safe-area-inset-bottom);
    }
    canvas {
      display: block;
      border-radius: 8px;
      transform-origin: center;
    }
    .viewport {
      position: relative;
      display: flex;
      justify-content: flex-start;
    }
    .viewport.clip {
      overflow: hidden;
      border-radius: 8px;
    }
    .viewport.clip canvas {
      border-radius: 0;
      flex: none;
    }
    .modes {
      position: absolute;
      top: max(18px, calc(env(safe-area-inset-top) + 8px));
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: rgba(0, 0, 0, 0.55);
      z-index: 2;
    }
    .modes button {
      border: 0;
      background: transparent;
      color: #d4d4d8;
      font: inherit;
      font-size: 13px;
      padding: 7px 12px;
      border-radius: 999px;
      cursor: pointer;
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .modes button.active {
      background: #fafafa;
      color: #09090b;
    }
    .dots {
      position: absolute;
      bottom: max(22px, calc(env(safe-area-inset-bottom) + 10px));
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 0;
      pointer-events: none;
    }
    /* Cada punto se pulsa en 24×24 px como mínimo (el puntito se ve igual de pequeño). */
    .dots .dot {
      pointer-events: auto;
      background: none;
      border: none;
      padding: 0;
      width: 24px;
      height: 24px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }
    .dots i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.35);
      transition: background 0.2s;
    }
    .dots i.on {
      background: #3b82f6;
    }
    .post-n {
      position: absolute;
      top: max(30px, calc(env(safe-area-inset-top) + 18px));
      left: 16px;
      color: #e4e4e7;
      font-size: 13px;
      background: rgba(0, 0, 0, 0.5);
      padding: 4px 10px;
      border-radius: 999px;
      pointer-events: none;
    }
    canvas.snap {
      transition: transform 0.25s ease;
    }
    .wrap {
      touch-action: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .bars {
      position: absolute;
      top: max(14px, env(safe-area-inset-top));
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 4px;
      padding: 0 10px;
      max-width: calc(100% - 24px);
      pointer-events: none;
    }
    .bars span {
      flex: 1;
      height: 3px;
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.35);
      overflow: hidden;
    }
    .bars i {
      display: block;
      height: 100%;
      background: #fff;
    }
    .replay {
      position: absolute;
      width: 72px;
      height: 72px;
      border-radius: 50%;
      border: none;
      background: rgba(0, 0, 0, 0.5);
      color: #fff;
      font-size: 32px;
      cursor: pointer;
    }
    .paused {
      position: absolute;
      width: 72px;
      height: 72px;
      border-radius: 50%;
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 38px;
      color: #fff;
      pointer-events: none;
    }
    .close {
      position: absolute;
      top: max(26px, calc(env(safe-area-inset-top) + 12px));
      right: 14px;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      border: none;
      background: rgba(0, 0, 0, 0.5);
      color: #fff;
      font-size: 18px;
      cursor: pointer;
    }
  `,
})
export class Preview implements AfterViewInit, OnDestroy {
  readonly tr = tr;
  readonly store = inject(EditorStore);
  private cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  readonly w = signal(270);
  readonly h = signal(480);
  private raf = 0;
  private ro?: ResizeObserver;
  /** Último estado pintado; se vacía al cambiar de tamaño (cambiar el canvas lo borra). */
  private last = '';
  /** Historia que se estaba editando al abrir (se vuelve a ella al cerrar). */
  private origin = 0;
  /** Reloj propio para las historias de solo fotos. */
  private photoT = 0;
  private lastNow = 0;
  readonly progress = signal(0);
  /** Posts: ver deslizando (como en Instagram) o la panorámica entera. */
  readonly mode = signal<'swipe' | 'pano'>('swipe');
  readonly slide = signal(0);
  readonly drag = signal(0);
  readonly dragging = signal(false);
  private dragX0: number | null = null;
  readonly swipe = computed(() => this.store.isPost() && this.store.slides() > 1 && this.mode() === 'swipe');
  readonly slideList = computed(() => Array.from({ length: this.store.slides() }));
  readonly canvasTransform = computed(() => {
    const z = this.zoom();
    const sw = this.w() / this.store.slides();
    const off = this.swipe() ? -this.slide() * sw + this.drag() : 0;
    return `translate(${off + z.x}px, ${z.y}px) scale(${z.s})`;
  });

  setMode(m: 'swipe' | 'pano') {
    this.mode.set(m);
    this.slide.set(0);
    queueMicrotask(() => this.fit());
  }

  /** Siguiente diapositiva (o el siguiente post al acabar). */
  private nextSlide() {
    if (this.swipe() && this.slide() < this.store.slides() - 1) return this.slide.update((v) => v + 1);
    const n = this.store.stories().length;
    if (n > 1 && this.store.current() < n - 1) {
      this.store.switchStory(this.store.current() + 1);
      this.slide.set(0);
      this.startStory();
    }
  }
  private prevSlide() {
    if (this.swipe() && this.slide() > 0) return this.slide.update((v) => v - 1);
    if (this.store.current() > 0 && this.store.stories().length > 1) {
      this.store.switchStory(this.store.current() - 1);
      this.slide.set(this.swipe() ? this.store.slides() - 1 : 0);
      this.startStory();
    }
  }
  readonly held = signal(false);
  readonly finished = signal(false);
  private downAt = 0;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private seenEnded = 0;

  readonly bars = computed(() => {
    const n = Math.max(1, this.store.stories().length);
    const cur = this.store.stories().length ? this.store.current() : 0;
    const p = this.progress();
    return Array.from({ length: n }, (_, i) => (i < cur ? 100 : i > cur ? 0 : p * 100));
  });

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close();
    else if (e.key === 'ArrowRight') (this.store.isPost() ? this.nextSlide() : this.next());
    else if (e.key === 'ArrowLeft') (this.store.isPost() ? this.prevSlide() : this.prev());
    else if (e.key === ' ') {
      e.preventDefault();
      this.setHeld(!this.held());
    }
  };

  constructor() {
    // Al acabar un vídeo (o historia con escenas), se pasa a la siguiente.
    effect(() => {
      const n = this.store.ended();
      if (n !== this.seenEnded) {
        this.seenEnded = n;
        // En un post no se pasa solo: el vídeo vuelve a empezar.
        queueMicrotask(() => (this.store.isPost() ? this.startStory() : this.next()));
      }
    });
  }

  ngAfterViewInit() {
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.wrap().nativeElement);
    this.fit();
    window.addEventListener('keydown', this.onKey);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    this.origin = this.store.current();
    this.seenEnded = this.store.ended();
    this.store.stopAtEnd = true;
    this.startStory();
    this.lastNow = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastNow) / 1000);
      this.lastNow = now;
      if (this.store.isVideo()) {
        this.progress.set(Math.min(1, this.store.now() / Math.max(0.1, this.store.duration())));
      } else if (!this.store.isPost() && !this.held() && !this.finished()) {
        this.photoT += dt;
        this.progress.set(Math.min(1, this.photoT / PHOTO_SECONDS));
        if (this.photoT >= PHOTO_SECONDS) this.next();
      }
      // Solo se repinta cuando hay un fotograma nuevo, cambia el tiempo o la historia.
      const sig =
        this.store.current() +
        '#' +
        this.store
          .videos()
          .map((m) => (m.el as HTMLVideoElement).currentTime.toFixed(3))
          .join('|') +
        '@' +
        this.store.now().toFixed(2);
      if (sig !== this.last) {
        this.last = sig;
        this.draw();
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener('keydown', this.onKey);
    this.store.stopAtEnd = false;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }

  /** Empieza la historia actual desde el principio. */
  private startStory() {
    this.finished.set(false);
    this.photoT = 0;
    this.progress.set(0);
    this.store.seek(0);
    if (this.store.isVideo() && !this.held()) this.store.play();
    this.last = '';
  }

  next() {
    const n = this.store.stories().length;
    const cur = this.store.current();
    if (n > 1 && cur < n - 1) {
      this.store.switchStory(cur + 1);
      this.startStory();
    } else {
      // Última: se queda al final, con el botón de volver a ver.
      this.store.pause();
      this.progress.set(1);
      this.finished.set(true);
    }
  }

  prev() {
    const cur = this.store.current();
    if (cur > 0 && this.store.stories().length > 1) this.store.switchStory(cur - 1);
    this.startStory();
  }

  restart() {
    if (this.store.stories().length > 1) this.store.switchStory(0);
    this.startStory();
  }

  private setHeld(v: boolean) {
    this.held.set(v);
    if (v) this.store.pause();
    else if (this.store.isVideo() && !this.finished()) this.store.play();
  }

  // Zoom con dos dedos (como en Instagram: al soltar vuelve a su tamaño).
  readonly zoom = signal({ s: 1, x: 0, y: 0 });
  readonly pinching = signal(false);
  private pts = new Map<number, { x: number; y: number }>();
  private pinch0: { d: number; mx: number; my: number } | null = null;
  private wasPinch = false;

  // Tocar a la izquierda: anterior; a la derecha: siguiente; mantener: pausa.
  onDown(e: PointerEvent) {
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pts.size === 2) {
      // Empieza el zoom: pausa y nada de pasar de historia al soltar.
      const [a, b] = [...this.pts.values()];
      this.pinch0 = { d: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      this.pinching.set(true);
      this.wasPinch = true;
      if (this.holdTimer) clearTimeout(this.holdTimer);
      this.setHeld(true);
      return;
    }
    if (this.pts.size > 2) return;
    this.wasPinch = false;
    if (this.swipe()) {
      this.dragX0 = e.clientX;
      this.dragging.set(true);
    }
    this.downAt = performance.now();
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.setHeld(true), 220);
  }

  onMove(e: PointerEvent) {
    if (!this.pts.has(e.pointerId)) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.dragX0 !== null && this.pts.size === 1) {
      this.drag.set(e.clientX - this.dragX0);
      if (Math.abs(this.drag()) > 8 && this.holdTimer) {
        clearTimeout(this.holdTimer);
        this.holdTimer = null;
      }
    }
    if (!this.pinch0 || this.pts.size < 2) return;
    const [a, b] = [...this.pts.values()];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const s = Math.max(1, Math.min(5, d / this.pinch0.d));
    this.zoom.set({ s, x: (a.x + b.x) / 2 - this.pinch0.mx, y: (a.y + b.y) / 2 - this.pinch0.my });
  }

  private endPinch() {
    this.pinch0 = null;
    this.pinching.set(false);
    this.zoom.set({ s: 1, x: 0, y: 0 });
    this.setHeld(false);
  }

  onUp(e: PointerEvent) {
    this.pts.delete(e.pointerId);
    if (this.wasPinch) {
      if (this.pts.size < 2 && this.pinch0) this.endPinch();
      if (this.pts.size === 0) this.wasPinch = false;
      return;
    }
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    const dx = this.drag();
    this.dragX0 = null;
    this.dragging.set(false);
    this.drag.set(0);
    if (this.held()) {
      this.setHeld(false);
      return;
    }
    // Deslizar con el dedo o el ratón para cambiar de diapositiva.
    if (this.swipe() && Math.abs(dx) > 40) return dx < 0 ? this.nextSlide() : this.prevSlide();
    if (performance.now() - this.downAt > 600) return;
    if (this.store.isPost()) {
      const r0 = this.wrap().nativeElement.getBoundingClientRect();
      return e.clientX < r0.left + r0.width * 0.3 ? this.prevSlide() : this.nextSlide();
    }
    if (this.finished()) return this.restart();
    const r = this.cv().nativeElement.getBoundingClientRect();
    if (e.clientX < r.left + r.width * 0.3) this.prev();
    else this.next();
  }

  onCancel(e: PointerEvent) {
    this.pts.delete(e.pointerId);
    if (this.holdTimer) clearTimeout(this.holdTimer);
    if (this.pinch0) this.endPinch();
    else if (this.held()) this.setHeld(false);
    if (this.pts.size === 0) this.wasPinch = false;
  }

  close() {
    this.store.pause();
    this.store.stopAtEnd = false;
    if (this.store.stories().length > 1 && this.store.current() !== this.origin) this.store.switchStory(this.origin);
    this.store.previewing.set(false);
  }

  private fit() {
    const r = this.wrap().nativeElement.getBoundingClientRect();
    const B = this.store.base();
    // Deslizando, lo que tiene que caber es una diapositiva; el lienzo mide todas.
    const per = this.swipe() ? this.store.slides() : 1;
    const bw = B.w / per;
    let h = r.height - (this.store.isPost() ? 120 : 8);
    let w = (h * bw) / B.h;
    if (w > r.width) {
      w = r.width;
      h = (w * B.h) / bw;
    }
    w *= per;
    this.w.set(Math.floor(w));
    this.h.set(Math.floor(h));
    const cv = this.cv().nativeElement;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.min(B.w, Math.round(w * dpr));
    cv.width = pw;
    cv.height = Math.round((pw * B.h) / B.w);
    this.last = ''; // el canvas se ha borrado: hay que volver a pintar
  }

  private draw() {
    const cv = this.cv().nativeElement;
    const ctx = cv.getContext('2d', { alpha: false });
    if (!ctx) return;
    const drawables = new Map<string, Drawable | null>();
    for (const m of this.store.renderMedia()) drawables.set(m.id, previewDrawable(m.id, sourceEl(m)));
    renderScene(ctx, cv.width, cv.height, this.store.scene(), drawables, false, this.store.now());
  }
}
