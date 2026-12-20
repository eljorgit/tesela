import { AfterViewInit, Component, ElementRef, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { previewDrawable } from '../../../core/frame-cache';
import { Drawable, renderScene } from '../../../core/render';

/** Vista previa a pantalla completa, sin barras ni controles de edición: tal cual se exporta. */
@Component({
  selector: 'app-preview',
  template: `
    <div class="wrap" #wrap (click)="store.toggle()">
      <canvas #cv [style.width.px]="w()" [style.height.px]="h()"></canvas>

      @if (store.isVideo()) {
        <div class="progress" [style.width.px]="w()">
          <span [style.width.%]="pct()"></span>
        </div>
        @if (!store.playing()) {
          <div class="paused"><i class="bi bi-play-fill"></i></div>
        }
      }

      <button class="close" (click)="$event.stopPropagation(); close()" aria-label="Cerrar vista previa">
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
    }
    .progress {
      position: absolute;
      top: max(14px, env(safe-area-inset-top));
      left: 50%;
      transform: translateX(-50%);
      height: 3px;
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.3);
      overflow: hidden;
      max-width: calc(100% - 24px);
    }
    .progress span {
      display: block;
      height: 100%;
      background: #fff;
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
  readonly pct = computed(() => (this.store.time() / Math.max(0.1, this.store.duration())) * 100);
  private raf = 0;
  /** Último estado pintado; se vacía al cambiar de tamaño (cambiar el canvas lo borra). */
  private last = '';
  private ro?: ResizeObserver;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close();
    if (e.key === ' ') {
      e.preventDefault();
      this.store.toggle();
    }
  };

  ngAfterViewInit() {
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(this.wrap().nativeElement);
    this.fit();
    window.addEventListener('keydown', this.onKey);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    this.store.seek(0);
    this.store.play();
    const loop = () => {
      // Solo se repinta cuando hay un fotograma nuevo de algún vídeo (o cambia el tiempo).
      const sig =
        this.store
          .videos()
          .map((m) => (m.el as HTMLVideoElement).currentTime.toFixed(3))
          .join('|') + '@' + this.store.now().toFixed(2);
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
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
  }

  close() {
    this.store.pause();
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
    for (const m of this.store.media()) drawables.set(m.id, previewDrawable(m.id, m.el));
    renderScene(ctx, cv.width, cv.height, this.store.scene(), drawables, false, this.store.now());
  }
}
