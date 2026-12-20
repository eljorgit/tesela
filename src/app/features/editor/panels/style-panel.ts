import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SelectButton } from 'primeng/selectbutton';
import { Slider } from 'primeng/slider';
import { EditorStore } from '../../../core/editor-store';
import { BackgroundMode } from '../../../core/models';

@Component({
  selector: 'app-style-panel',
  imports: [FormsModule, SelectButton, Slider],
  template: `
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
        <input
          type="color"
          class="color"
          [value]="store.style().color"
          (input)="store.setStyle({ color: $any($event.target).value })"
        />
      </div>
    }

    @if (store.style().background === 'blur') {
      <div class="label">Desenfocar a partir de</div>
      <div class="thumb-pick">
        @for (m of store.media(); track m.id; let i = $index) {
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

    <div class="slider-row">
      <span>Separación</span>
      <p-slider [min]="0" [max]="80" [ngModel]="store.style().gap" (ngModelChange)="store.setStyle({ gap: $event })" />
      <b>{{ store.style().gap }}</b>
    </div>
    <div class="slider-row">
      <span>Margen</span>
      <p-slider
        [min]="0"
        [max]="160"
        [ngModel]="store.style().padding"
        (ngModelChange)="store.setStyle({ padding: $event })"
      />
      <b>{{ store.style().padding }}</b>
    </div>
    <div class="slider-row">
      <span>Esquinas</span>
      <p-slider [min]="0" [max]="100" [ngModel]="store.style().radius" (ngModelChange)="store.setStyle({ radius: $event })" />
      <b>{{ store.style().radius }}</b>
    </div>
  `,
  styleUrl: './panels.scss',
})
export class StylePanel {
  readonly store = inject(EditorStore);
  readonly backgrounds: { label: string; value: BackgroundMode }[] = [
    { label: 'Blanco', value: 'white' },
    { label: 'Negro', value: 'black' },
    { label: 'Desenfoque', value: 'blur' },
    { label: 'Color', value: 'color' },
  ];

  setBg(v: BackgroundMode) {
    this.store.setStyle({ background: v });
  }
}
