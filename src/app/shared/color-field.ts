import { TranslatePipe } from '@ngx-translate/core';
import { AppSlider } from './slider';
import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ColorPicker } from 'primeng/colorpicker';
import { Popover } from 'primeng/popover';

const PALETTE = [
  '#ffffff', '#f4f4f5', '#a1a1aa', '#3f3f46', '#18181b', '#000000',
  '#ff4d6d', '#ff8fab', '#ffb703', '#fb8500', '#f4e3c3', '#d4a373',
  '#06d6a0', '#2a9d8f', '#118ab2', '#4361ee', '#7209b7', '#c77dff',
];

function normalize(v: string): string | null {
  let s = v.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toLowerCase()}` : null;
}

/** Selector de color: muestra el color y abre una rueda completa, código hexadecimal y paleta. */
@Component({
  selector: 'app-color-field',
  imports: [TranslatePipe, FormsModule, ColorPicker, Popover, AppSlider],
  template: `
    <button class="field" type="button" (click)="pop.toggle($event)" [attr.aria-label]="'Color ' + value()">
      <span class="chip" [style.background]="value()"></span>
      <span class="hex">{{ value().toUpperCase() }}</span>
    </button>

    <p-popover #pop appendTo="body">
      <div class="picker" role="group" [attr.aria-label]="'COLOR_FIELD.CHOOSE_A_COLOR' | translate">
        <!-- Con teclado se usa el código o la paleta; el área de color es solo para el ratón o el dedo. -->
        <p-colorpicker aria-hidden="true" [inline]="true" format="hex" [ngModel]="value()" (ngModelChange)="fromPicker($event)" />
        <!-- Lo mismo que el área y la barra de tono, con teclado: tono, saturación y luz. -->
        <div class="hsl">
          <label><span>{{ 'COLOR_FIELD.HUE' | translate }}</span><app-slider [label]="'COLOR_FIELD.HUE' | translate" [min]="0" [max]="360" [ngModel]="hsl()[0]" (ngModelChange)="setHsl(0, $event)" /></label>
          <label><span>{{ 'COMMON.SATURATION' | translate }}</span><app-slider [label]="'COMMON.SATURATION' | translate" [min]="0" [max]="100" [ngModel]="hsl()[1]" (ngModelChange)="setHsl(1, $event)" /></label>
          <label><span>{{ 'COLOR_FIELD.LIGHTNESS' | translate }}</span><app-slider [label]="'COLOR_FIELD.LIGHTNESS' | translate" [min]="0" [max]="100" [ngModel]="hsl()[2]" (ngModelChange)="setHsl(2, $event)" /></label>
        </div>
        <div class="hex-row">
          <span class="chip big" [style.background]="value()"></span>
          <span class="hash">#</span>
          <input
            class="hex-input"
            [value]="hexText()"
            (input)="onHex($any($event.target).value)"
            maxlength="7"
            spellcheck="false"
            autocomplete="off"
            [attr.aria-label]="'COLOR_FIELD.HEX_CODE' | translate"
          />
        </div>
        <label class="native">
          <input type="color" [value]="value()" (input)="set($any($event.target).value)" />
          <span>{{ 'COLOR_FIELD.MORE_COLORS' | translate }}</span>
        </label>
        <div class="palette">
          @for (c of palette; track c) {
            <button type="button" class="sw" [style.background]="c" [attr.aria-label]="c" [class.active]="value() === c" [attr.aria-pressed]="value() === c" (click)="set(c)"></button>
          }
        </div>
      </div>
    </p-popover>
  `,
  styles: `
    .hsl {
      display: grid;
      gap: 2px;
      margin-top: 8px;
    }
    .hsl label {
      display: grid;
      grid-template-columns: 74px 1fr;
      align-items: center;
      font-size: 12px;
      color: #a1a1aa;
    }
    .native {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #a1a1aa;
      margin: 8px 0 4px;
      cursor: pointer;
    }
    .native input {
      width: 32px;
      height: 24px;
      padding: 0;
      border: 1px solid #3f3f46;
      border-radius: 6px;
      background: none;
      cursor: pointer;
    }
    :host {
      display: inline-block;
    }
    .field {
      font: inherit;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 10px 4px 4px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--text);
      cursor: pointer;
    }
    .chip {
      width: 24px;
      height: 24px;
      border-radius: 50%;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
      flex: none;
    }
    .chip.big {
      width: 28px;
      height: 28px;
      border-radius: 8px;
    }
    .hex {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
    }
    .picker {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 214px;
    }
    .hex-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .hash {
      color: var(--muted);
    }
    .hex-input {
      flex: 1;
      min-width: 0;
      font: inherit;
      font-size: 16px;
      text-transform: uppercase;
      padding: 6px 8px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: #0b0b0d;
      color: var(--text);
    }
    .palette {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 6px;
    }
    .sw {
      aspect-ratio: 1;
      border-radius: 50%;
      border: none;
      padding: 0;
      cursor: pointer;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.15);
    }
    .sw.active {
      box-shadow: 0 0 0 2px #111, 0 0 0 4px #fff;
    }
    :host ::ng-deep .p-colorpicker-panel {
      width: 214px;
    }
  `,
})
export class ColorField {
  readonly value = input.required<string>();
  readonly valueChange = output<string>();
  readonly palette = PALETTE;
  private typing = signal<string | null>(null);
  readonly hexText = computed(() => this.typing() ?? this.value().replace('#', '').toUpperCase());

  set(c: string) {
    this.typing.set(null);
    this.valueChange.emit(c);
  }

  /** El tono elegido se recuerda aunque el color sea gris (en un gris el tono no se puede leer del color). */
  private readonly keptHue = signal<number | null>(null);
  readonly hsl = computed(() => {
    const h = toHsl(this.value());
    const k = this.keptHue();
    return (h[1] === 0 || h[2] === 0 || h[2] === 100) && k !== null ? ([k, h[1], h[2]] as [number, number, number]) : h;
  });
  setHsl(i: number, v: number) {
    const h = [...this.hsl()] as [number, number, number];
    h[i] = Math.round(v);
    this.keptHue.set(h[0]);
    // Si es gris y se toca el tono, se le da algo de color para que el cambio se vea.
    if (i === 0 && h[1] === 0) h[1] = 60;
    if (i === 0 && (h[2] === 0 || h[2] === 100)) h[2] = 50;
    this.set(fromHsl(h[0], h[1], h[2]));
  }

  fromPicker(v: string) {
    const c = normalize(String(v ?? ''));
    if (c && c !== this.value()) this.set(c);
  }

  onHex(v: string) {
    this.typing.set(v.replace('#', '').toUpperCase());
    const c = normalize(v);
    if (c) this.valueChange.emit(c);
  }
}

function toHsl(hex: string): [number, number, number] {
  const n = parseInt((hex || '#000000').slice(1, 7), 16) || 0;
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(sat * 100), Math.round(l * 100)];
}

function fromHsl(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
