import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';

/**
 * Quitar el fondo: automático (personas) o tocando lo que se quiere conservar (cualquier cosa).
 * Se ve la foto; al tocar, se recorta y aparece el resultado sobre cuadros.
 */
@Component({
  selector: 'app-cutout-picker',
  imports: [Button, Dialog],
  template: `
    <p-dialog
      header="Quitar el fondo"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="true"
      appendTo="body"
      [style]="{ width: 'min(520px, 94vw)' }"
    >
      @if (media(); as m) {
        <p class="muted">Rodea con el dedo lo que quieras conservar, o tócalo: una persona, un coche, una taza… Todo lo demás desaparece.</p>
        <div
          class="frame"
          [class.busy]="busy()"
          [style.aspect-ratio]="m.width + ' / ' + m.height"
          (pointerdown)="down($event)"
          (pointermove)="moveP($event)"
          (pointerup)="up($event)"
          (pointercancel)="stroke.set([])"
        >
          <img [src]="showCut() && m.cutoutEl ? m.cutoutEl.src : $any(m.el).src" alt="" [class.cut]="showCut()" />
          @if (stroke().length > 1) {
            <svg class="lasso" viewBox="0 0 1 1" preserveAspectRatio="none">
              <polygon [attr.points]="strokePoints()" vector-effect="non-scaling-stroke" />
            </svg>
          }
          @if (dot(); as d) {
            <span class="dot" [style.left.%]="d.x * 100" [style.top.%]="d.y * 100"></span>
          }
          @if (busy()) {
            <span class="wait"><i class="bi bi-arrow-repeat spin"></i> Recortando…</span>
          }
        </div>
        <div class="actions">
          <p-button label="Solo personas (automático)" icon="bi bi-person" severity="secondary" [outlined]="true" size="small" [disabled]="busy()" (onClick)="run(null)" />
          @if (showCut()) {
            <p-button label="Listo" icon="bi bi-check-lg" size="small" (onClick)="visible.set(false)" />
          }
        </div>
        <p class="muted small">Se hace en tu dispositivo: la foto no se sube a ningún sitio. La primera vez descarga el modelo.</p>
      }
    </p-dialog>
  `,
  styles: `
    .muted {
      color: var(--muted);
      font-size: 13px;
      margin: 0 0 10px;
      line-height: 1.5;
    }
    .small {
      font-size: 12px;
      margin-top: 10px;
    }
    .frame {
      position: relative;
      width: 100%;
      max-height: 62vh;
      margin: 0 auto;
      border-radius: 12px;
      overflow: hidden;
      cursor: crosshair;
      background: repeating-conic-gradient(#27272a 0 25%, #18181b 0 50%) 0 0 / 16px 16px;
    }
    .frame img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
      user-select: none;
      -webkit-user-drag: none;
    }
    .frame.busy img {
      opacity: 0.55;
    }
    .frame {
      touch-action: none;
    }
    .lasso {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .lasso polygon {
      fill: rgba(255, 255, 255, 0.18);
      stroke: #fff;
      stroke-width: 2.5;
      stroke-dasharray: 6 5;
    }
    .dot {
      position: absolute;
      width: 18px;
      height: 18px;
      margin: -9px 0 0 -9px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.45);
      pointer-events: none;
    }
    .wait {
      position: absolute;
      left: 50%;
      bottom: 12px;
      transform: translateX(-50%);
      background: rgba(0, 0, 0, 0.7);
      color: #fff;
      font-size: 12px;
      padding: 6px 12px;
      border-radius: 999px;
    }
    .spin {
      display: inline-block;
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
      margin-top: 12px;
    }
  `,
})
export class CutoutPicker {
  readonly store = inject(EditorStore);
  readonly visible = model(false);
  readonly mediaId = input<string | null>(null);
  /** 'cell': la foto de la celda; 'sticker': la foto libre elegida. */
  readonly target = input<'cell' | 'sticker' | 'top'>('sticker');
  readonly done = output<void>();

  readonly busy = signal(false);
  readonly dot = signal<{ x: number; y: number } | null>(null);
  private readonly version = signal(0);
  readonly media = computed(() => {
    this.version();
    const id = this.mediaId();
    return id ? (this.store.mediaById(id) ?? null) : null;
  });
  readonly showCut = computed(() => {
    this.version();
    return !!this.media()?.cutoutEl && this.done_();
  });
  private readonly done_ = signal(false);

  /** Trazo del dedo: si es corto es un toque; si es largo, rodea lo que se quiere conservar. */
  readonly stroke = signal<{ x: number; y: number }[]>([]);
  readonly strokePoints = computed(() => this.stroke().map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' '));
  private rect: DOMRect | null = null;
  private startPx = { x: 0, y: 0 };
  private moved = 0;

  private norm(e: PointerEvent) {
    const r = this.rect!;
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }

  down(e: PointerEvent) {
    if (this.busy()) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this.rect = el.getBoundingClientRect();
    this.startPx = { x: e.clientX, y: e.clientY };
    this.moved = 0;
    this.dot.set(null);
    this.stroke.set([this.norm(e)]);
  }

  moveP(e: PointerEvent) {
    if (!this.rect || !this.stroke().length) return;
    this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.startPx.x, e.clientY - this.startPx.y));
    const p = this.norm(e);
    const last = this.stroke().at(-1)!;
    if (Math.hypot(p.x - last.x, p.y - last.y) > 0.006) this.stroke.update((l) => [...l, p]);
  }

  up(e: PointerEvent) {
    if (!this.rect || !this.stroke().length) return;
    const pts = this.stroke();
    if (this.moved < 12 || pts.length < 4) {
      this.stroke.set([]);
      this.run(this.norm(e));
    } else {
      this.run(null, pts);
    }
    this.rect = null;
  }

  async run(point: { x: number; y: number } | null, lasso: { x: number; y: number }[] | null = null) {
    const id = this.mediaId();
    if (!id) return;
    this.dot.set(point);
    if (!lasso) this.stroke.set([]);
    this.busy.set(true);
    const ok =
      this.target() === 'cell'
        ? await this.store.setBgRemoved(id, true, point, lasso).then(() => !!this.media()?.bgRemoved)
        : await this.store.cutAt(id, point, lasso);
    this.busy.set(false);
    if (ok) {
      this.done_.set(true);
      this.version.update((v) => v + 1);
      this.done.emit();
    }
  }

  /** Al abrir de nuevo, se empieza mostrando la foto original. */
  reset() {
    this.done_.set(false);
    this.dot.set(null);
    this.stroke.set([]);
  }
}
