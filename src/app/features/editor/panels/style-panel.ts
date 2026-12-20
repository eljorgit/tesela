import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectButton } from 'primeng/selectbutton';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { BackgroundMode, FRAMES, Gradient } from '../../../core/models';
import { ColorField } from '../../../shared/color-field';
import { paletteOf } from '../../../core/palette';

const DEFAULT_GRADIENT: Gradient = { from: '#ff4d6d', to: '#4361ee', angle: 180 };

@Component({
  selector: 'app-style-panel',
  imports: [FormsModule, SelectButton, AppSlider, ColorField],
  template: `
    @if (palette().colors.length) {
      <div class="label first">Colores de tus fotos</div>
      <div class="swatches">
        @for (c of palette().colors; track c) {
          <button
            class="sw"
            [style.background]="c"
            [class.active]="store.style().background === 'color' && store.style().color === c"
            (click)="store.setStyle({ background: 'color', color: c })"
            [attr.aria-label]="'Fondo ' + c"
            data-no-tr
          ></button>
        }
      </div>
      <div class="grad-presets">
        @for (g of palette().gradients; track $index) {
          <button
            class="grad"
            [style.background]="'linear-gradient(' + grad().angle + 'deg, ' + g.from + ', ' + g.to + ')'"
            [class.active]="store.style().background === 'gradient' && isGrad({ from: g.from, to: g.to, angle: grad().angle })"
            (click)="store.setStyle({ background: 'gradient', gradient: { from: g.from, to: g.to, angle: grad().angle } })"
            aria-label="Degradado con los colores de tus fotos"
          ></button>
        }
      </div>
    }

    <div class="label">Fondo</div>
    <p-selectbutton
      [options]="backgrounds"
      optionLabel="label"
      optionValue="value"
      [allowEmpty]="false"
      [ngModel]="store.style().background"
      (ngModelChange)="setBg($event)"
      size="small"
    />

    @if (store.style().background === 'color') {
      <div class="row">
        <span>Color</span>
        <app-color-field [value]="store.style().color" (valueChange)="store.setStyle({ color: $event })" />
      </div>
    }

    @if (store.style().background === 'gradient') {
      <div class="grad-presets">
        @for (g of gradients; track $index) {
          <button
            class="grad"
            [style.background]="css(g)"
            [class.active]="isGrad(g)"
            (click)="setGrad(g)"
            aria-label="Degradado predefinido"
          ></button>
        }
      </div>
      <div class="row">
        <span>Colores</span>
        <span class="grad-colors">
          <app-color-field [value]="grad().from" (valueChange)="patchGrad({ from: $event })" />
          <button class="reset" (click)="patchGrad({ from: grad().to, to: grad().from })" aria-label="Invertir colores">
            <i class="bi bi-arrow-left-right"></i>
          </button>
          <app-color-field [value]="grad().to" (valueChange)="patchGrad({ to: $event })" />
        </span>
      </div>
      <div class="slider-row">
        <span>Ángulo</span>
        <app-slider [min]="0" [max]="360" [ngModel]="grad().angle" (ngModelChange)="patchGrad({ angle: $event })" />
        <b>{{ grad().angle }}°</b>
        <button class="reset" [disabled]="grad().angle === 180" (click)="patchGrad({ angle: 180 })" aria-label="Restablecer">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>
    }

    @if (store.style().background === 'blur') {
      <div class="label">Desenfocar a partir de</div>
      <div class="thumb-pick">
        @for (m of store.media(); track m.id) {
          <button
            class="thumb"
            [class.active]="(store.style().blurSourceId ?? store.media()[0]?.id) === m.id"
            (click)="store.setStyle({ blurSourceId: m.id })"
          >
            <img [src]="m.thumb" alt="" />
          </button>
        }
      </div>
    }

    <div class="label">Marco</div>
    <div class="chips">
      @for (f of frames; track f.id) {
        <button class="chip" [class.active]="(store.style().frame ?? 'none') === f.id" (click)="store.setStyle({ frame: f.id })">{{ f.label }}</button>
      }
    </div>
    @if ((store.style().frame ?? 'none') !== 'none') {
      <div class="sub-label">Color del marco</div>
      <app-color-field
        [value]="store.style().frameColor || (store.style().frame === 'polaroid' ? '#fbfaf7' : '#ffffff')"
        (valueChange)="store.setStyle({ frameColor: $event })"
      />
    }

    <div class="label">Separación entre fotos</div>
    <div class="row">
      <span>Color</span>
      <span class="grad-colors">
        <button class="pill" [class.active]="!store.style().gapColor" (click)="store.setStyle({ gapColor: null })">Como el fondo</button>
        <app-color-field [value]="store.style().gapColor ?? '#ffffff'" (valueChange)="store.setStyle({ gapColor: $event })" />
      </span>
    </div>
    @if (palette().colors.length) {
      <div class="swatches small">
        @for (c of palette().colors; track c) {
          <button
            class="sw"
            [style.background]="c"
            [class.active]="store.style().gapColor === c"
            (click)="store.setStyle({ gapColor: c })"
            [attr.aria-label]="'Separación ' + c"
            data-no-tr
          ></button>
        }
      </div>
    }
    <div class="slider-row">
      <span>Grosor</span>
      <app-slider [min]="0" [max]="80" [ngModel]="store.style().gap" (ngModelChange)="store.setStyle({ gap: $event })" />
      <b>{{ store.style().gap }}</b>
      <button class="reset" [disabled]="store.style().gap === 0" (click)="store.setStyle({ gap: 0 })" aria-label="Restablecer">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>
    <div class="slider-row">
      <span>Margen</span>
      <app-slider [min]="0" [max]="160" [ngModel]="store.style().padding" (ngModelChange)="store.setStyle({ padding: $event })" />
      <b>{{ store.style().padding }}</b>
      <button class="reset" [disabled]="store.style().padding === 0" (click)="store.setStyle({ padding: 0 })" aria-label="Restablecer">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>
    <div class="slider-row">
      <span>Esquinas</span>
      <app-slider [min]="0" [max]="100" [ngModel]="store.style().radius" (ngModelChange)="store.setStyle({ radius: $event })" />
      <b>{{ store.style().radius }}</b>
      <button class="reset" [disabled]="store.style().radius === 0" (click)="store.setStyle({ radius: 0 })" aria-label="Restablecer">
        <i class="bi bi-arrow-counterclockwise"></i>
      </button>
    </div>
  `,
  styleUrl: './panels.scss',
})
export class StylePanel {
  readonly frames = FRAMES;
  readonly store = inject(EditorStore);
  readonly backgrounds: { label: string; value: BackgroundMode }[] = [
    { label: 'Blanco', value: 'white' },
    { label: 'Negro', value: 'black' },
    { label: 'Desenfoque', value: 'blur' },
    { label: 'Color', value: 'color' },
    { label: 'Degradado', value: 'gradient' },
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
