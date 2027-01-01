import { TranslatePipe } from '@ngx-translate/core';
import { ChipSelect } from '../../../shared/chip-select';
import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { BackgroundMode, FRAMES, frameDefaultColor, Gradient } from '../../../core/models';
import { ColorField } from '../../../shared/color-field';
import { paletteOf } from '../../../core/palette';
import { tr } from '../../../core/i18n';

const DEFAULT_GRADIENT: Gradient = { from: '#ff4d6d', to: '#4361ee', angle: 180 };

@Component({
  selector: 'app-style-panel',
  imports: [TranslatePipe, ChipSelect, FormsModule, AppSlider, ColorField],
  template: `
    <div class="label first">{{ 'STYLE_PANEL.SPACING_AND_CORNERS' | translate }}</div>
    <div class="space-presets">
      @for (p of spacePresets; track p.label) {
        <button class="sp" [class.active]="isSpace(p)" [attr.aria-pressed]="isSpace(p)" (click)="store.setStyle({ gap: p.gap, padding: p.padding, radius: p.radius })" [attr.aria-label]="p.label">
          <svg viewBox="0 0 36 64" width="30" height="52" aria-hidden="true">
            <rect x="0" y="0" width="36" height="64" rx="3" class="bgr" />
            @for (r of spaceRects(p); track $index) {
              <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" [attr.rx]="r.r" class="cel" />
            }
          </svg>
          <span>{{ p.label }}</span>
        </button>
      }
    </div>
    <div class="slider-row">
      <span>{{ 'STYLE_PANEL.SPACING' | translate }}</span>
      <app-slider [min]="0" [max]="80" [ngModel]="store.style().gap" (ngModelChange)="store.setStyle({ gap: $event })" />
      <b>{{ store.style().gap }}</b>
      <button class="reset" [disabled]="store.style().gap === 0" (click)="store.setStyle({ gap: 0 })" [attr.aria-label]="'COMMON.RESET' | translate">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>
    <div class="slider-row">
      <span>{{ 'STYLE_PANEL.MARGIN' | translate }}</span>
      <app-slider [min]="0" [max]="160" [ngModel]="store.style().padding" (ngModelChange)="store.setStyle({ padding: $event })" />
      <b>{{ store.style().padding }}</b>
      <button class="reset" [disabled]="store.style().padding === 0" (click)="store.setStyle({ padding: 0 })" [attr.aria-label]="'COMMON.RESET' | translate">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>
    <div class="slider-row">
      <span>{{ 'STYLE_PANEL.CORNERS' | translate }}</span>
      <app-slider [min]="0" [max]="100" [ngModel]="store.style().radius" (ngModelChange)="store.setStyle({ radius: $event })" />
      <b>{{ store.style().radius }}</b>
      <button class="reset" [disabled]="store.style().radius === 0" (click)="store.setStyle({ radius: 0 })" [attr.aria-label]="'COMMON.RESET' | translate">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>

    @if (palette().colors.length) {
      <div class="label">{{ 'STYLE_PANEL.COLORS_FROM_YOUR_PHOTOS' | translate }}</div>
      <div class="swatches">
        @for (c of palette().colors; track c) {
          <button
            class="sw"
            [style.background]="c"
            [class.active]="store.style().background === 'color' && store.style().color === c" [attr.aria-pressed]="store.style().background === 'color' && store.style().color === c"
            (click)="store.setStyle({ background: 'color', color: c })"
            [attr.aria-label]="tr('COMMON.BACKGROUND') + ' ' + c"
           
          ></button>
        }
      </div>
      <div class="grad-presets">
        @for (g of palette().gradients; track $index; let i = $index) {
          <button
            class="grad"
            [style.background]="'linear-gradient(' + grad().angle + 'deg, ' + g.from + ', ' + g.to + ')'"
            [class.active]="store.style().background === 'gradient' && isGrad({ from: g.from, to: g.to, angle: grad().angle })" [attr.aria-pressed]="store.style().background === 'gradient' && isGrad({ from: g.from, to: g.to, angle: grad().angle })"
            (click)="store.setStyle({ background: 'gradient', gradient: { from: g.from, to: g.to, angle: grad().angle } })"
            [attr.aria-label]="tr('STYLE_PANEL.GRADIENT_WITH_YOUR_PHOTO_COLORS', { p1: '' + (i + 1) }) + ' (' + g.from + ' → ' + g.to + ')'"
           
          ></button>
        }
      </div>
    }

    <div class="label">{{ 'COMMON.BACKGROUND' | translate }}</div>
    <app-chips [label]="'COMMON.BACKGROUND' | translate" [options]="backgrounds" [value]="store.style().background" (valueChange)="setBg($event)" />

    @if (store.style().background === 'color') {
      <div class="row">
        <span>Color</span>
        <app-color-field [value]="store.style().color" (valueChange)="store.setStyle({ color: $event })" />
      </div>
    }

    @if (store.style().background === 'gradient') {
      <div class="grad-presets">
        @for (g of gradients; track $index; let i = $index) {
          <button
            class="grad"
            [style.background]="css(g)"
            [class.active]="isGrad(g)" [attr.aria-pressed]="isGrad(g)"
            (click)="setGrad(g)"
            [attr.aria-label]="tr('STYLE_PANEL.PRESET_GRADIENT', { p1: '' + (i + 1) }) + ' (' + g.from + ' → ' + g.to + ')'"
           
          ></button>
        }
      </div>
      <div class="row">
        <span>{{ 'STYLE_PANEL.COLORS' | translate }}</span>
        <span class="grad-colors">
          <app-color-field [value]="grad().from" (valueChange)="patchGrad({ from: $event })" />
          <button class="reset" (click)="patchGrad({ from: grad().to, to: grad().from })" [attr.aria-label]="'STYLE_PANEL.SWAP_COLORS' | translate">
            <i class="bi bi-arrow-left-right"></i>
          </button>
          <app-color-field [value]="grad().to" (valueChange)="patchGrad({ to: $event })" />
        </span>
      </div>
      <div class="slider-row">
        <span>{{ 'STYLE_PANEL.ANGLE' | translate }}</span>
        <app-slider [min]="0" [max]="360" [ngModel]="grad().angle" (ngModelChange)="patchGrad({ angle: $event })" />
        <b>{{ grad().angle }}°</b>
        <button class="reset" [disabled]="grad().angle === 180" (click)="patchGrad({ angle: 180 })" [attr.aria-label]="'COMMON.RESET' | translate">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>
    }

    @if (store.style().background === 'blur') {
      <div class="label">{{ 'STYLE_PANEL.BLUR_FROM' | translate }}</div>
      <div class="thumb-pick">
        @for (m of store.media(); track m.id; let i = $index) {
          <button
            class="thumb"
            [attr.aria-label]="(m.kind === 'video' ? tr('COMMON.VIDEO') : tr('COMMON.PHOTO_2')) + ' ' + (i + 1)"
           
            [class.active]="(store.style().blurSourceId ?? store.media()[0]?.id) === m.id" [attr.aria-pressed]="(store.style().blurSourceId ?? store.media()[0]?.id) === m.id"
            (click)="store.setStyle({ blurSourceId: m.id })"
          >
            <img [src]="m.thumb" alt="" />
          </button>
        }
      </div>
    }

    <div class="label">{{ 'COMMON.FRAME' | translate }}</div>
    <div class="chips">
      @for (f of frames; track f.id) {
        <button class="chip" [class.active]="(store.style().frame ?? 'none') === f.id" [attr.aria-pressed]="(store.style().frame ?? 'none') === f.id" (click)="store.setStyle({ frame: f.id, frameColor: '' })">{{ f.label }}</button>
      }
    </div>
    @if ((store.style().frame ?? 'none') !== 'none') {
      <div class="sub-label">{{ 'STYLE_PANEL.FRAME_COLOR' | translate }}</div>
      <div class="row">
        <span class="grad-colors">
          <button class="pill" [class.active]="!store.style().frameColor" [attr.aria-pressed]="!store.style().frameColor" (click)="store.setStyle({ frameColor: '' })">{{ 'STYLE_PANEL.DEFAULT' | translate }}</button>
          <button class="pill" [class.active]="store.style().frameColor === bgColor()" [attr.aria-pressed]="store.style().frameColor === bgColor()" (click)="store.setStyle({ frameColor: bgColor() })">{{ 'STYLE_PANEL.SAME_AS_BACKGROUND' | translate }}</button>
          <app-color-field
            [value]="store.style().frameColor || frameColor(store.style().frame)"
            (valueChange)="store.setStyle({ frameColor: $event })"
          />
        </span>
      </div>
      <div class="swatches small">
        @for (c of frameSwatches(); track c) {
          <button
            class="sw"
            [style.background]="c"
            [class.active]="store.style().frameColor === c" [attr.aria-pressed]="store.style().frameColor === c"
            (click)="store.setStyle({ frameColor: c })"
            [attr.aria-label]="tr('STYLE_PANEL.FRAME_COLOR') + ' ' + c"
           
          ></button>
        }
      </div>
    }

    <div class="label">{{ 'STYLE_PANEL.SPACING_COLOR' | translate }}</div>
    <div class="row">
      <span>Color</span>
      <span class="grad-colors">
        <button class="pill" [class.active]="!store.style().gapColor" [attr.aria-pressed]="!store.style().gapColor" (click)="store.setStyle({ gapColor: null })">{{ 'STYLE_PANEL.SAME_AS_BACKGROUND' | translate }}</button>
        <app-color-field [value]="store.style().gapColor ?? '#ffffff'" (valueChange)="store.setStyle({ gapColor: $event })" />
      </span>
    </div>
    @if (palette().colors.length) {
      <div class="swatches small">
        @for (c of palette().colors; track c) {
          <button
            class="sw"
            [style.background]="c"
            [class.active]="store.style().gapColor === c" [attr.aria-pressed]="store.style().gapColor === c"
            (click)="store.setStyle({ gapColor: c })"
            [attr.aria-label]="tr('STYLE_PANEL.SPACING') + ' ' + c"
           
          ></button>
        }
      </div>
    }
  `,
  styleUrl: './panels.scss',
})
export class StylePanel {
  readonly tr = tr;
  readonly frames = FRAMES;
  readonly frameColor = frameDefaultColor;
  /** Espacio entre fotos, margen y esquinas de un toque. */
  readonly spacePresets = [
    { get label() { return tr('STYLE_PANEL.NO_BORDERS'); }, gap: 0, padding: 0, radius: 0 },
    { get label() { return tr('STYLE_PANEL.THIN'); }, gap: 8, padding: 8, radius: 0 },
    { get label() { return tr('STYLE_PANEL.THICK'); }, gap: 24, padding: 24, radius: 0 },
    { get label() { return tr('STYLE_PANEL.ROUNDED'); }, gap: 16, padding: 16, radius: 32 },
    { get label() { return tr('STYLE_PANEL.BUBBLES'); }, gap: 24, padding: 40, radius: 90 },
    { get label() { return tr('STYLE_PANEL.AIRY'); }, gap: 20, padding: 80, radius: 10 },
    { get label() { return tr('STYLE_PANEL.FOR_FRAMES'); }, gap: 12, padding: 72, radius: 0 },
  ];

  isSpace(p: { gap: number; padding: number; radius: number }) {
    const st = this.store.style();
    return st.gap === p.gap && st.padding === p.padding && st.radius === p.radius;
  }

  /** Miniatura: 4 celdas con ese espacio (escala de la base 1080 a 36 px). */
  spaceRects(p: { gap: number; padding: number; radius: number }) {
    const k = 36 / 1080;
    const pad = p.padding * k;
    const gap = p.gap * k;
    const w = (36 - pad * 2 - gap) / 2;
    const h = (64 - pad * 2 - gap) / 2;
    const r = Math.min(p.radius * k, w / 2);
    return [0, 1].flatMap((i) => [0, 1].map((j) => ({ x: pad + i * (w + gap), y: pad + j * (h + gap), w, h, r })));
  }
  /** Color del fondo (el sólido, o el primero del degradado). */
  readonly bgColor = computed(() => {
    const st = this.store.style();
    if (st.background === 'gradient' && st.gradient) return st.gradient.from;
    if (st.background === 'black') return '#000000';
    if (st.background === 'white') return '#ffffff';
    return st.color;
  });
  /** Básicos y los colores de tus fotos. */
  readonly frameSwatches = computed(() => {
    const base = ['#ffffff', '#000000', '#fbfaf7', '#d9c7a7', '#ff4d6d', '#ff9f1c', '#ffd166', '#06d6a0', '#4cc9f0', '#9b5de5'];
    return [...new Set([...base, ...this.palette().colors])];
  });
  readonly store = inject(EditorStore);
  readonly backgrounds: { label: string; value: BackgroundMode }[] = [
    { get label() { return tr('STYLE_PANEL.WHITE'); }, value: 'white' },
    { get label() { return tr('STYLE_PANEL.BLACK'); }, value: 'black' },
    { get label() { return tr('STYLE_PANEL.BLUR'); }, value: 'blur' },
    { label: 'Color', value: 'color' },
    { get label() { return tr('STYLE_PANEL.GRADIENT'); }, value: 'gradient' },
  ];

  readonly gradients: Gradient[] = [
    { from: '#ff4d6d', to: '#4361ee', angle: 180 },
    { from: '#ffb703', to: '#fb5607', angle: 180 },
    { from: '#06d6a0', to: '#118ab2', angle: 180 },
    { from: '#f4e3c3', to: '#d4a373', angle: 180 },
    { from: '#c77dff', to: '#3a0ca3', angle: 135 },
    { from: '#18181b', to: '#52525b', angle: 180 },
    { from: '#ff8fab', to: '#ffe5ec', angle: 180 },
    { from: '#0b132b', to: '#5bc0be', angle: 200 },
  ];

  readonly grad = computed(() => this.store.style().gradient ?? DEFAULT_GRADIENT);

  /** Colores principales de las fotos del collage (se recalcula al cambiar las fotos). */
  readonly palette = computed(() => {
    const els = this.store
      .media()
      .map((m) => m.el as HTMLImageElement | HTMLVideoElement)
      .filter(Boolean);
    return paletteOf(els);
  });

  css(g: Gradient) {
    return `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`;
  }

  isGrad(g: Gradient) {
    const c = this.grad();
    return c.from === g.from && c.to === g.to;
  }

  setGrad(g: Gradient) {
    this.store.setStyle({ gradient: { ...g } });
  }

  patchGrad(p: Partial<Gradient>) {
    this.store.setStyle({ gradient: { ...this.grad(), ...p } });
  }

  setBg(v: BackgroundMode) {
    this.store.setStyle({ background: v });
  }
}
