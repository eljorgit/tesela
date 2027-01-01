import { TranslatePipe } from '@ngx-translate/core';
import { tr } from '../../../core/i18n';
import { Component, computed, inject, input, model, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';
import { CropRect, alphaBox, cropAround } from '../../../core/crop-shape';
import { findFocus } from '../../../core/smart-crop';
import { ChipSelect } from '../../../shared/chip-select';

type Handle = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/** Recortar una foto de encima: arrastra el recuadro o sus esquinas, o deja que encuadre solo. */
@Component({
  selector: 'app-crop-dialog',
  imports: [TranslatePipe, Button, Dialog, ChipSelect],
  template: `
    <p-dialog
      [header]="'COMMON.CROP' | translate"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      (onShow)="load()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="true"
      appendTo="body"
      [style]="{ width: 'min(520px, 94vw)' }"
    >
      @if (src(); as s) {
        <div class="frame" [style.aspect-ratio]="s.w + ' / ' + s.h" [style.width]="'min(100%, calc(60vh * ' + s.w + ' / ' + s.h + '))'">
          <img [src]="s.url" alt="" draggable="false" />
          <div class="shade" [style.clip-path]="shadeClip()"></div>
          <div
            class="box"
            [style.left.%]="r().x * 100"
            [style.top.%]="r().y * 100"
            [style.width.%]="r().w * 100"
            [style.height.%]="r().h * 100"
            (pointerdown)="down($event, 'move')"
          >
            @for (h of handles; track h) {
              <span [class]="'h ' + h" (pointerdown)="down($event, h)"></span>
            }
          </div>
        </div>
        <div class="sub">{{ 'COMMON.RATIO' | translate }}</div>
        <app-chips [label]="'COMMON.RATIO' | translate" [options]="aspects" [value]="aspect()" (valueChange)="setAspect($event)" />
        <div class="actions">
          <p-button [label]="'CROP_DIALOG.AUTO_FRAME' | translate" icon="bi bi-magic" severity="secondary" [outlined]="true" size="small" [loading]="busy()" (onClick)="auto()" />
          <p-button [label]="'COMMON.NO_CROP' | translate" severity="secondary" [text]="true" size="small" (onClick)="r.set({ x: 0, y: 0, w: 1, h: 1 }); aspect.set(0)" />
          <p-button [label]="'COMMON.DONE' | translate" icon="bi bi-check-lg" size="small" (onClick)="save()" />
        </div>
      }
    </p-dialog>
  `,
  styles: `
    .frame {
      position: relative;
      width: 100%;
      max-height: 60vh;
      margin: 0 auto;
      touch-action: none;
      user-select: none;
    }
    .frame img {
      width: 100%;
      height: 100%;
      object-fit: fill;
      display: block;
      border-radius: 6px;
    }
    .shade {
      position: absolute;
      inset: 0;
      background: rgba(0, 0, 0, 0.6);
      pointer-events: none;
    }
    .box {
      position: absolute;
      border: 2px solid #fff;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4);
      cursor: move;
      touch-action: none;
      background-image:
        linear-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px),
        linear-gradient(90deg, rgba(255, 255, 255, 0.35) 1px, transparent 1px);
      background-size: 33.333% 33.333%;
      background-position: -1px -1px;
    }
    .h {
      position: absolute;
      width: 26px;
      height: 26px;
      touch-action: none;
    }
    .h::after {
      content: '';
      position: absolute;
      width: 14px;
      height: 14px;
      border: 4px solid #fff;
    }
    .h.nw {
      left: -13px;
      top: -13px;
      cursor: nwse-resize;
    }
    .h.nw::after {
      left: 9px;
      top: 9px;
      border-right: 0;
      border-bottom: 0;
    }
    .h.ne {
      right: -13px;
      top: -13px;
      cursor: nesw-resize;
    }
    .h.ne::after {
      right: 9px;
      top: 9px;
      border-left: 0;
      border-bottom: 0;
    }
    .h.sw {
      left: -13px;
      bottom: -13px;
      cursor: nesw-resize;
    }
    .h.sw::after {
      left: 9px;
      bottom: 9px;
      border-right: 0;
      border-top: 0;
    }
    .h.se {
      right: -13px;
      bottom: -13px;
      cursor: nwse-resize;
    }
    .h.se::after {
      right: 9px;
      bottom: 9px;
      border-left: 0;
      border-top: 0;
    }
    .sub {
      font-size: 12px;
      color: var(--muted);
      margin: 14px 0 6px;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
      margin-top: 14px;
    }
  `,
})
export class CropDialog {
  readonly store = inject(EditorStore);
  readonly visible = model(false);
  readonly stickerId = input<string | null>(null);

  readonly handles: Handle[] = ['nw', 'ne', 'sw', 'se'];
  readonly aspects = [
    { get label() { return tr('CROP_DIALOG.FREE'); }, value: 0 },
    { label: '1:1', value: 1 },
    { label: '4:5', value: 4 / 5 },
    { label: '3:4', value: 3 / 4 },
    { label: '9:16', value: 9 / 16 },
    { label: '16:9', value: 16 / 9 },
  ];
  readonly r = signal<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  readonly aspect = signal(0);
  readonly busy = signal(false);
  readonly src = signal<{ url: string; w: number; h: number; el: HTMLImageElement } | null>(null);

  readonly shadeClip = computed(() => {
    const r = this.r();
    const p = (x: number, y: number) => `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`;
    // Todo menos el recuadro (polígono con agujero).
    return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${p(r.x, r.y)}, ${p(r.x + r.w, r.y)}, ${p(r.x + r.w, r.y + r.h)}, ${p(r.x, r.y + r.h)}, ${p(r.x, r.y)})`;
  });

  private sticker() {
    return this.store.stickers().find((s) => s.id === this.stickerId()) ?? null;
  }

  load() {
    const s = this.sticker();
    const m = s ? this.store.mediaById(s.mediaId) : undefined;
    if (!s || !m) return this.src.set(null);
    const el = (s.cut && m.cutoutEl ? m.cutoutEl : m.el) as HTMLImageElement;
    this.src.set({ url: el.src, w: el.naturalWidth, h: el.naturalHeight, el });
    this.r.set(s.crop ?? (s.cut ? alphaBox(el) : null) ?? { x: 0, y: 0, w: 1, h: 1 });
    this.aspect.set(0);
  }

  /** Proporción en fracciones de la imagen (w/h del recorte en píxeles = aspect). */
  private fracAspect(a: number) {
    const s = this.src()!;
    return (a * s.h) / s.w;
  }

  setAspect(a: number) {
    this.aspect.set(a);
    if (!a) return;
    const r = this.r();
    const s = this.src()!;
    const c = cropAround(r.x + r.w / 2, r.y + r.h / 2, a, s.w / s.h);
    this.r.set(c);
  }

  private drag: { h: Handle; x: number; y: number; r: CropRect; W: number; H: number } | null = null;

  down(e: PointerEvent, h: Handle) {
    e.stopPropagation();
    e.preventDefault();
    const frame = (e.currentTarget as HTMLElement).closest('.frame') as HTMLElement;
    const b = frame.getBoundingClientRect();
    this.drag = { h, x: e.clientX, y: e.clientY, r: { ...this.r() }, W: b.width, H: b.height };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => this.move(ev);
    const up = () => {
      this.drag = null;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    const dx = (e.clientX - d.x) / d.W;
    const dy = (e.clientY - d.y) / d.H;
    const o = d.r;
    const MIN = 0.06;
    let { x, y, w, h } = o;
    if (d.h === 'move') {
      x = Math.min(1 - w, Math.max(0, o.x + dx));
      y = Math.min(1 - h, Math.max(0, o.y + dy));
    } else {
      const left = d.h === 'nw' || d.h === 'sw';
      const top = d.h === 'nw' || d.h === 'ne';
      let x0 = o.x;
      let y0 = o.y;
      let x1 = o.x + o.w;
      let y1 = o.y + o.h;
      if (left) x0 = Math.min(x1 - MIN, Math.max(0, x0 + dx));
      else x1 = Math.max(x0 + MIN, Math.min(1, x1 + dx));
      if (top) y0 = Math.min(y1 - MIN, Math.max(0, y0 + dy));
      else y1 = Math.max(y0 + MIN, Math.min(1, y1 + dy));
      w = x1 - x0;
      h = y1 - y0;
      const a = this.aspect();
      if (a) {
        // Mantener la proporción: manda el ancho, y si no cabe, el alto.
        const fa = this.fracAspect(a);
        h = w / fa;
        const maxH = top ? y1 : 1 - y0;
        if (h > maxH) {
          h = maxH;
          w = h * fa;
        }
        if (left) x0 = x1 - w;
        if (top) y0 = y1 - h;
      }
      x = x0;
      y = y0;
    }
    this.r.set({ x, y, w, h });
  }

  async auto() {
    const s = this.src();
    if (!s) return;
    this.busy.set(true);
    try {
      const f = await findFocus(s.el);
      const a = this.aspect() || (this.r().w * s.w) / (this.r().h * s.h);
      const fx = f?.x ?? 0.5;
      const fy = f?.y ?? 0.5;
      // Un poco más cerrado que la foto entera, para que se note el encuadre.
      const full = cropAround(fx, fy, a, s.w / s.h);
      const z = 0.8;
      const w = full.w * z;
      const h = full.h * z;
      this.r.set({ x: Math.min(1 - w, Math.max(0, fx - w / 2)), y: Math.min(1 - h, Math.max(0, fy - h / 2)), w, h });
    } finally {
      this.busy.set(false);
    }
  }

  save() {
    const id = this.stickerId();
    const r = this.r();
    const full = r.x < 0.002 && r.y < 0.002 && r.w > 0.996 && r.h > 0.996;
    if (id) this.store.updateSticker(id, { crop: full ? null : r });
    this.visible.set(false);
  }
}
