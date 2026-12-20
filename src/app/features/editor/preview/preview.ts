import { AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, inject, signal, viewChild } from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { previewDrawable } from '../../../core/frame-cache';
import { sourceEl } from '../../../core/models';
import { Drawable, renderScene } from '../../../core/render';

/** Lo que dura en la vista previa una historia de solo fotos (como en Instagram). */
const PHOTO_SECONDS = 5;

/** Vista previa a pantalla completa, sin barras ni controles de edición: tal cual se exporta. */
@Component({
  selector: 'app-preview',
  template: `
    <div
      class="wrap"
      #wrap
      (pointerdown)="onDown($event)"
      (pointermove)="onMove($event)"
      (pointerup)="onUp($event)"
      (pointercancel)="onCancel($event)"
      (contextmenu)="$event.preventDefault()"
    >
      <canvas
        #cv
        [style.width.px]="w()"
        [style.height.px]="h()"
        [style.transform]="'translate(' + zoom().x + 'px,' + zoom().y + 'px) scale(' + zoom().s + ')'"
        [class.snap]="!pinching()"
      ></canvas>

      <!-- Una barra por historia, como en Instagram -->
      <div class="bars" [style.width.px]="w()">
        @for (b of bars(); track $index) {
          <span><i [style.width.%]="b"></i></span>
        }
      </div>

      @if (finished()) {
        <button class="replay" (pointerdown)="$event.stopPropagation()" (click)="restart()" aria-label="Ver de nuevo">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      } @else if (held()) {
        <div class="paused"><i class="bi bi-pause-fill"></i></div>
      }

      <button class="close" (pointerdown)="$event.stopPropagation()" (click)="close()" aria-label="Cerrar vista previa">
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
    else if (e.key === 'ArrowRight') this.next();
    else if (e.key === 'ArrowLeft') this.prev();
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
        queueMicrotask(() => this.next());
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
      } else if (!this.held() && !this.finished()) {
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
    this.downAt = performance.now();
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.setHeld(true), 220);
  }

  onMove(e: PointerEvent) {
    if (!this.pts.has(e.pointerId)) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
    if (this.held()) {
      this.setHeld(false);
      return;
    }
    if (performance.now() - this.downAt > 600) return;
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
    let h = r.height - 8;
    let w = (h * B.w) / B.h;
    if (w > r.width) {
      w = r.width;
      h = (w * B.h) / B.w;
    }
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
