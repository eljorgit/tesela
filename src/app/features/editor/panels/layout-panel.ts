import { Component, computed, inject } from '@angular/core';
import { Button } from 'primeng/button';
import { EditorStore } from '../../../core/editor-store';
import { Preset, computeLayout } from '../../../core/layout';

const TW = 36;
const TH = 64;

@Component({
  selector: 'app-layout-panel',
  imports: [Button],
  template: `
    <div class="presets">
      @for (p of thumbs(); track p.preset.id) {
        <button
          class="preset"
          [class.active]="store.presetId() === p.preset.id"
          (click)="store.applyPreset(p.preset)"
          [attr.aria-label]="'Diseño ' + ($index + 1)"
        >
          <svg [attr.viewBox]="'0 0 ' + TW + ' ' + TH" [attr.width]="TW" [attr.height]="TH">
            @for (r of p.rects; track $index) {
              <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" rx="1.5" />
            }
          </svg>
        </button>
      }
    </div>

    @if (twoBlocks()) {
      <div class="label">Proporción</div>
      <div class="chips">
        @for (r of ratios; track r.v) {
          <button class="chip" [class.active]="isRatio(r.v)" (click)="store.setRootRatio(r.v)">{{ r.label }}</button>
        }
      </div>
    }

    <div class="actions">
      <p-button
        label="Girar diseño"
        icon="bi bi-arrow-repeat"
        severity="secondary"
        size="small"
        [text]="true"
        (onClick)="store.rotateLayout()"
      />
      <p-button
        label="Igualar"
        icon="bi bi-distribute-vertical"
        severity="secondary"
        size="small"
        [text]="true"
        (onClick)="store.equalizeLayout()"
      />
    </div>
    <p class="hint">
      Arrastra las barras blancas para cambiar el tamaño. Pellizca una foto para ampliarla o girarla. Mantén pulsada una celda y arrástrala encima de otra para
      intercambiarlas; tócala para ver sus opciones.
    </p>
  `,
  styleUrl: './panels.scss',
})
export class LayoutPanel {
  readonly store = inject(EditorStore);
  readonly TW = TW;
  readonly TH = TH;

  readonly ratios = [
    { v: 1 / 4, label: '25 / 75' },
    { v: 1 / 3, label: '33 / 67' },
    { v: 0.4, label: '40 / 60' },
    { v: 1 / 2, label: '50 / 50' },
    { v: 0.6, label: '60 / 40' },
    { v: 2 / 3, label: '67 / 33' },
    { v: 3 / 4, label: '75 / 25' },
  ];

  readonly thumbs = computed(() =>
    this.store.presets().map((preset: Preset) => ({
      preset,
      rects: computeLayout(preset.node, { x: 2, y: 2, w: TW - 4, h: TH - 4 }, 2).cells,
    })),
  );

  readonly twoBlocks = computed(() => {
    this.store.version();
    const l = this.store.layout();
    return l.kind === 'split' && l.children.length === 2;
  });

  isRatio(v: number) {
    this.store.version();
    const l = this.store.layout();
    return l.kind === 'split' && Math.abs(l.sizes[0] - v) < 0.005;
  }
}
