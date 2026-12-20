import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SelectButton } from 'primeng/selectbutton';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { TEXT_FONTS, TextStyle } from '../../../core/models';
import { ColorField } from '../../../shared/color-field';

const EMOJIS = [
  '❤️', '😍', '🥰', '😂', '🔥', '✨', '🌟', '⭐', '🎉', '🥳', '😎', '🙌',
  '👏', '💯', '🌈', '☀️', '🌙', '🌊', '🏖️', '🏔️', '🌸', '🌻', '🍀', '🍕',
  '🍦', '☕', '🍷', '🎂', '🎈', '🎁', '📸', '✈️', '🚗', '🏡', '🐶', '🐱',
  '💖', '💫', '🎶', '📍', '👋', '😘', '🤩', '😴', '🤍', '🖤', '💛', '💙',
];

@Component({
  selector: 'app-text-panel',
  imports: [FormsModule, AppSlider, SelectButton, ColorField, DecimalPipe],
  template: `
    <div class="tools two">
      <button class="tool row" (click)="store.addText()"><i class="bi bi-fonts"></i><span>Añadir texto</span></button>
      <button class="tool row" [class.active]="emojiOpen()" (click)="emojiOpen.set(!emojiOpen())">
        <i class="bi bi-emoji-smile"></i><span>Emoji</span>
      </button>
    </div>

    @if (emojiOpen()) {
      <div class="emoji-grid" data-no-tr>
        @for (e of emojis; track e) {
          <button (click)="store.addEmoji(e); emojiOpen.set(false)" [attr.aria-label]="e">{{ e }}</button>
        }
      </div>
    }

    @if (store.texts().length > 1) {
      <div class="label">En el lienzo</div>
      <div class="chips" data-no-tr>
        @for (t of store.texts(); track t.id) {
          <button class="chip ellipsis" [class.active]="store.selectedTextId() === t.id" (click)="store.selectText(t.id)">
            {{ t.text.split('\n')[0] || '…' }}
          </button>
        }
      </div>
    }

    @if (store.selectedText(); as t) {
      <div class="label">Texto</div>
      <textarea
        class="text-input"
        rows="2"
        data-no-tr
        [value]="t.text"
        (input)="store.updateText(t.id, { text: $any($event.target).value })"
      ></textarea>

      <div class="label">Letra</div>
      <div class="fonts">
        @for (f of fonts; track f.id) {
          <button
            class="font"
            [class.active]="t.font === f.id"
            [style.font-family]="f.css"
            [style.font-weight]="f.weight"
            (click)="store.updateText(t.id, { font: f.id })"
          >
            {{ f.label }}
          </button>
        }
      </div>

      <div class="slider-row">
        <span>Tamaño</span>
        <app-slider [min]="16" [max]="600" [ngModel]="t.size" (ngModelChange)="store.updateText(t.id, { size: $event })" />
        <b>{{ t.size | number: '1.0-0' }}</b>
        <button class="reset" [disabled]="t.size === 96" (click)="store.updateText(t.id, { size: 96 })" aria-label="Restablecer">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>
      <div class="slider-row">
        <span>Giro</span>
        <app-slider [min]="-180" [max]="180" [ngModel]="deg()" (ngModelChange)="store.updateText(t.id, { rotation: ($event * Math.PI) / 180 })" />
        <b>{{ deg() }}°</b>
        <button class="reset" [disabled]="deg() === 0" (click)="store.updateText(t.id, { rotation: 0 })" aria-label="Restablecer">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>

      <div class="label">Color</div>
      <app-color-field [value]="t.color" (valueChange)="store.updateText(t.id, { color: $event })" />

      <div class="label">Estilo</div>
      <p-selectbutton
        [options]="styleOptions"
        optionLabel="label"
        optionValue="value"
        [allowEmpty]="false"
        [ngModel]="t.style"
        (ngModelChange)="setStyle(t.id, $event)"
        size="small"
      />
      @if (t.style === 'box' || t.style === 'outline') {
        <div class="sub-label">{{ t.style === 'box' ? 'Color de la caja' : 'Color del contorno' }}</div>
        <app-color-field [value]="t.boxColor" (valueChange)="store.updateText(t.id, { boxColor: $event })" />
      }

      <div class="label">Alineación</div>
      <div class="chips">
        <button class="chip" [class.active]="t.align === 'left'" (click)="store.updateText(t.id, { align: 'left' })" aria-label="Izquierda">
          <i class="bi bi-text-left"></i>
        </button>
        <button class="chip" [class.active]="t.align === 'center'" (click)="store.updateText(t.id, { align: 'center' })" aria-label="Centro">
          <i class="bi bi-text-center"></i>
        </button>
        <button class="chip" [class.active]="t.align === 'right'" (click)="store.updateText(t.id, { align: 'right' })" aria-label="Derecha">
          <i class="bi bi-text-right"></i>
        </button>
        <button class="chip" (click)="center(t.id)"><i class="bi bi-align-center"></i> Centrar en el lienzo</button>
      </div>

      <div class="tools">
        <button class="tool" (click)="store.duplicateText(t.id)"><i class="bi bi-copy"></i><span>Duplicar</span></button>
        <button class="tool" [disabled]="isLast()" (click)="store.reorderText(t.id, 1)"><i class="bi bi-front"></i><span>Delante</span></button>
        <button class="tool" [disabled]="isFirst()" (click)="store.reorderText(t.id, -1)"><i class="bi bi-back"></i><span>Detrás</span></button>
        <button class="tool danger" (click)="store.removeText(t.id)"><i class="bi bi-trash3"></i><span>Quitar</span></button>
      </div>
      <p class="hint">Arrastra el texto en el lienzo para moverlo y pellízcalo para cambiar el tamaño o girarlo. Se pega al centro.</p>
    } @else if (!store.texts().length) {
      <p class="hint">
        Añade títulos, frases o emojis encima del collage.
        @if (store.isPost() && store.slides() > 1) {
          En un carrusel, un texto puede cruzar de una diapositiva a otra.
        }
      </p>
    } @else {
      <p class="hint">Toca un texto del lienzo para editarlo.</p>
    }
  `,
  styleUrl: './panels.scss',
})
export class TextPanel {
  readonly store = inject(EditorStore);
  readonly fonts = TEXT_FONTS;
  readonly emojis = EMOJIS;
  readonly emojiOpen = signal(false);
  readonly Math = Math;
  readonly styleOptions: { label: string; value: TextStyle }[] = [
    { label: 'Sin fondo', value: 'plain' },
    { label: 'Sombra', value: 'shadow' },
    { label: 'Caja', value: 'box' },
    { label: 'Contorno', value: 'outline' },
  ];

  readonly deg = computed(() => Math.round(((this.store.selectedText()?.rotation ?? 0) * 180) / Math.PI));
  readonly isFirst = computed(() => this.store.texts()[0]?.id === this.store.selectedTextId());
  readonly isLast = computed(() => this.store.texts().at(-1)?.id === this.store.selectedTextId());

  setStyle(id: string, style: TextStyle) {
    const t = this.store.texts().find((x) => x.id === id);
    if (!t) return;
    // Caja: si el texto es blanco, caja negra translúcida; si es oscuro, blanca.
    const patch: Partial<typeof t> = { style };
    if (style === 'box' && (t.boxColor === '#000000' || t.boxColor === '#ffffff')) {
      patch.boxColor = /^#f/i.test(t.color) ? '#000000' : '#ffffff';
    }
    this.store.updateText(id, patch);
  }

  center(id: string) {
    const n = this.store.slides();
    const t = this.store.texts().find((x) => x.id === id);
    if (!t) return;
    // En un carrusel, al centro de la diapositiva en la que está.
    const slide = Math.min(n - 1, Math.floor(t.x * n));
    this.store.updateText(id, { x: n > 1 ? (slide + 0.5) / n : 0.5, y: 0.5 });
  }
}
