import { ChipSelect } from '../../../shared/chip-select';
import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { CutoutPicker } from './cutout-picker';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { Sticker, TEXT_FONTS, TextStyle } from '../../../core/models';
import { ColorField } from '../../../shared/color-field';

/** Emojis a mano, por temas (el teclado del dispositivo tiene todos). */
const EMOJI_GROUPS: { label: string; list: string }[] = [
  { label: 'Caras', list: '😀😃😄😁😆😅🤣😂🙂😉😊😇🥰😍🤩😘😗😚😋😛😜🤪😝🤗🤭🤫🤔😐😏😒🙄😬😌😔😴🤤😷🥵🥶🥴😵🤯🤠🥳😎🤓🧐😕😟🙁😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈💀🤡👻👽🤖😺' },
  { label: 'Gestos', list: '👋🤚✋🖖👌🤌🤏✌️🤞🫶🤟🤘🤙👈👉👆👇☝️👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💪🦾👀👁️👄💋🫦' },
  { label: 'Corazones', list: '❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💟❤️‍🔥✨⭐🌟💫💥💯🔥🎉🎊🥳🎈🎁🎀🏆🥇' },
  { label: 'Naturaleza', list: '☀️🌤️⛅🌈☁️🌧️⛈️❄️☃️🌙⭐🌊🌸🌺🌻🌹🌷💐🌼🍀🌿🌴🌵🍁🍂🌲🏔️🏝️🏖️🌋🐶🐱🐭🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🦄🐝🦋🐢🐬🐳🦒' },
  { label: 'Comida', list: '🍕🍔🍟🌭🌮🌯🥗🍝🍜🍣🍱🍤🥐🥞🧇🧀🍳🥑🍓🍒🍑🍍🥭🍉🍇🍋🍌🍎🍰🎂🧁🍩🍪🍫🍬🍦🍧☕🍵🧋🥤🍺🍻🥂🍷🍸🍹🍾' },
  { label: 'Planes', list: '✈️🚗🚕🚲🛴🚂🚢⛵🗺️🧳📍🏠🏡🏙️🌃🌆🎡🎢🎠⛺🏕️🎵🎶🎤🎧🎸🎹🎮🎬📸📷🎨🏀⚽🎾🏐🏈🏊🏄🚴🧘💃🕺🛍️💍👑🎓📚💻📱' },
  { label: 'Símbolos', list: '✅❌⭕❗❓‼️💤💬💭🗯️➡️⬅️⬆️⬇️↗️🔝🆕🆒🆓🔴🟠🟡🟢🔵🟣⚫⚪🟥🟧🟨🟩🟦🟪⬛⬜🔶🔷💠🔆♻️☮️☯️♈🔔📌🖊️✏️🔗' },
];

function splitEmojis(s: string): string[] {
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  return [...seg.segment(s)].map((x) => x.segment).filter((g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g));
}

@Component({
  selector: 'app-text-panel',
  imports: [ChipSelect, CutoutPicker, FormsModule, AppSlider, ColorField, DecimalPipe],
  template: `
    <div class="tools">
      <button class="tool" (click)="emojiOpen.set(false); store.addText()">
        <i [class]="store.texts().length ? 'bi bi-plus-lg' : 'bi bi-fonts'"></i><span>{{ store.texts().length ? 'Otro texto' : 'Texto' }}</span>
      </button>
      <button class="tool" [class.active]="emojiOpen()" (click)="toggleEmoji()">
        <i class="bi bi-emoji-smile"></i><span>Emoji</span>
      </button>
      <button class="tool" (click)="emojiOpen.set(false); photoInput.click()">
        <i [class]="store.stickers().length ? 'bi bi-plus-lg' : 'bi bi-image'"></i><span>{{ store.stickers().length ? 'Otra foto' : 'Foto' }}</span>
      </button>
    </div>
    <app-cutout-picker #picker [(visible)]="cutOpen" [mediaId]="cutMedia()" target="sticker" />
    <input #photoInput type="file" accept="image/*" multiple hidden (change)="addPhotos($event)" />

    @if (emojiOpen()) {
      <div class="emoji-box">
        <input
          #emojiField
          class="emoji-field"
          type="text"
          inputmode="text"
          enterkeyhint="done"
          autocomplete="off"
          [placeholder]="emojiPlaceholder"
          (input)="onEmojiInput($event)"
          data-no-tr
        />
        <p class="hint">{{ keyboardHint }}</p>
        <div class="emoji-tabs">
          @for (g of emojiGroups; track g.label; let i = $index) {
            <button class="chip" [class.active]="emojiTab() === i" (click)="emojiTab.set(i)"><span data-no-tr>{{ first(g.list) }}</span> {{ g.label }}</button>
          }
        </div>
        <div class="emoji-grid" data-no-tr>
          @for (e of shownEmojis(); track $index) {
            <button (click)="store.addEmoji(e); emojiOpen.set(false)" [attr.aria-label]="e">{{ e }}</button>
          }
        </div>
      </div>
    }

    @if (store.stickers().length) {
      <div class="label">Fotos encima</div>
      <div class="stk-list">
        @for (s of store.stickers(); track s.id) {
          <button class="stk-thumb" [class.active]="store.selectedStickerId() === s.id" (click)="store.selectSticker(s.id)" [attr.aria-label]="'Foto ' + ($index + 1)">
            <img [src]="thumbOf(s)" alt="" />
          </button>
        }
      </div>
    }

    @if (!emojiOpen() && store.selectedSticker(); as s) {
      <div class="label-row">
        <div class="label">Foto elegida</div>
        <div class="mini-actions">
          <button (click)="store.reorderSticker(s.id, 1)" aria-label="Delante" title="Delante"><i class="bi bi-front"></i></button>
          <button (click)="store.reorderSticker(s.id, -1)" aria-label="Detrás" title="Detrás"><i class="bi bi-back"></i></button>
          <button class="danger" (click)="store.removeSticker(s.id)" aria-label="Quitar" title="Quitar"><i class="bi bi-trash3"></i></button>
        </div>
      </div>
      <app-chips [options]="cutOptions" [value]="s.cut" (valueChange)="setCut(s, $event)" [disabled]="!!store.cutting()" />
      @if (s.cut) {
        <div class="chips" style="margin-top: 8px">
          <button class="chip" (click)="openCut(s.mediaId)"><i class="bi bi-hand-index"></i> Elegir qué recortar</button>
        </div>
      }
      <div class="slider-row">
        <span>Tamaño</span>
        <app-slider [min]="60" [max]="2400" [step]="10" [ngModel]="s.w" (ngModelChange)="store.updateSticker(s.id, { w: $event })" />
        <b>{{ Math.round((s.w / 1080) * 100) }}%</b>
      </div>
      <div class="slider-row">
        <span>Giro</span>
        <app-slider [min]="-180" [max]="180" [step]="1" [ngModel]="stkDeg()" (ngModelChange)="store.updateSticker(s.id, { rotation: ($event * Math.PI) / 180 })" />
        <b>{{ stkDeg() }}°</b>
      </div>
      <div class="chips">
        <button class="chip" [class.active]="s.shadow" (click)="store.updateSticker(s.id, { shadow: !s.shadow })"><i class="bi bi-shadows"></i> Sombra</button>
        <button class="chip" (click)="centerSticker(s.id)"><i class="bi bi-align-center"></i> Centrar</button>
      </div>
      <p class="hint">Arrástrala por donde quieras, incluso entre diapositivas de un carrusel. Péllizcala para cambiar el tamaño o girarla.</p>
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

    @if (!emojiOpen() && store.selectedText(); as t) {
      <div class="label-row">
        <div class="label">Texto elegido</div>
        <div class="mini-actions">
          <button (click)="store.duplicateText(t.id)" aria-label="Duplicar" title="Duplicar"><i class="bi bi-copy"></i></button>
          <button [disabled]="isLast()" (click)="store.reorderText(t.id, 1)" aria-label="Delante" title="Delante"><i class="bi bi-front"></i></button>
          <button [disabled]="isFirst()" (click)="store.reorderText(t.id, -1)" aria-label="Detrás" title="Detrás"><i class="bi bi-back"></i></button>
          <button class="danger" (click)="store.removeText(t.id)" aria-label="Quitar" title="Quitar"><i class="bi bi-trash3"></i></button>
        </div>
      </div>
      <textarea
        class="text-input"
        rows="2"
        data-no-tr
        [value]="t.text"
        (input)="store.updateText(t.id, { text: $any($event.target).value })"
      ></textarea>

      <div class="label-row">
        <div class="label">Letra</div>
        <button class="more-btn" (click)="allFonts.set(!allFonts())">
          {{ allFonts() ? 'Ver menos' : 'Ver más (' + fonts.length + ')' }}
          <i [class]="allFonts() ? 'bi bi-chevron-up' : 'bi bi-chevron-down'"></i>
        </button>
      </div>
      <div class="fonts grid">
        @for (f of shownFonts(); track f.id) {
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
      <app-chips [options]="styleOptions" [value]="t.style" (valueChange)="setStyle(t.id, $event)" />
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

      <p class="hint">Arrastra el texto en el lienzo para moverlo y péllizcalo para cambiar el tamaño o girarlo. Se pega al centro.</p>
    } @else if (store.selectedSticker()) {
      <!-- foto elegida: sus controles van arriba -->
    } @else if (!store.texts().length && !store.stickers().length) {
      <p class="hint">
        Añade títulos, emojis o fotos libres encima del collage (también sin fondo, para recortar a una persona).
        @if (store.isPost() && store.slides() > 1) {
          En un carrusel, un texto puede cruzar de una diapositiva a otra.
        }
      </p>
    } @else {
      <p class="hint">Toca un texto o una foto del lienzo para editarla.</p>
    }
  `,
  styleUrl: './panels.scss',
})
export class TextPanel {
  readonly store = inject(EditorStore);
  readonly fonts = TEXT_FONTS;
  readonly emojiGroups = EMOJI_GROUPS;
  readonly emojiTab = signal(0);
  readonly shownEmojis = computed(() => splitEmojis(EMOJI_GROUPS[this.emojiTab()].list));
  readonly emojiField = viewChild<ElementRef<HTMLInputElement>>('emojiField');
  /** En el propio cuadro: cómo abrir los emojis del sistema en cada dispositivo. */
  readonly emojiPlaceholder = /Mac/.test(navigator.platform)
    ? 'Escribe un emoji · Ctrl + Cmd + Espacio'
    : /Win/.test(navigator.platform)
      ? 'Escribe un emoji · Windows + . (punto)'
      : 'Toca y elige en el teclado de emojis 😀';
  /** En el ordenador, cómo abrir el selector de emojis del sistema. */
  readonly keyboardHint = /Mac/.test(navigator.platform)
    ? 'En Mac: Ctrl + Cmd + Espacio dentro del cuadro.'
    : /Win/.test(navigator.platform)
      ? 'En Windows: tecla Windows + . (punto) dentro del cuadro.'
      : 'En el móvil se abre el teclado: cambia a la pestaña de emojis.';

  first(list: string) {
    return splitEmojis(list)[0] ?? '';
  }

  toggleEmoji() {
    this.emojiOpen.set(!this.emojiOpen());
    // Con el cuadro enfocado se abre el teclado del móvil (de ahí, a la pestaña de emojis).
    if (this.emojiOpen()) setTimeout(() => this.emojiField()?.nativeElement.focus(), 50);
  }

  onEmojiInput(e: Event) {
    const el = e.target as HTMLInputElement;
    const found = splitEmojis(el.value);
    if (!found.length) return;
    for (const em of found) this.store.addEmoji(em);
    el.value = '';
    el.blur();
    this.emojiOpen.set(false);
  }
  readonly emojiOpen = signal(false);
  readonly allFonts = signal(false);
  /** Una cosa u otra: al elegir un texto o una foto, se cierra la sección de emojis. */
  private readonly closeEmojiOnSelect = effect(() => {
    if (this.store.selectedTextId() || this.store.selectedStickerId()) untracked(() => this.emojiOpen.set(false));
  });
  /** Plegado: dos filas (las 8 primeras, y la elegida si no está entre ellas). */
  readonly shownFonts = computed(() => {
    if (this.allFonts()) return this.fonts;
    const first = this.fonts.slice(0, 8);
    const cur = this.fonts.find((f) => f.id === this.store.selectedText()?.font);
    return cur && !first.includes(cur) ? [...first.slice(0, 7), cur] : first;
  });
  readonly Math = Math;
  readonly styleOptions: { label: string; value: TextStyle }[] = [
    { label: 'Sin fondo', value: 'plain' },
    { label: 'Sombra', value: 'shadow' },
    { label: 'Caja', value: 'box' },
    { label: 'Contorno', value: 'outline' },
  ];

  readonly cutOptions = [
    { label: 'Con fondo', value: false },
    { label: 'Sin fondo', value: true, icon: 'bi-scissors' },
  ];
  readonly cutOpen = signal(false);
  readonly cutMedia = signal<string | null>(null);
  readonly picker = viewChild<CutoutPicker>('picker');

  openCut(mediaId: string) {
    this.cutMedia.set(mediaId);
    this.picker()?.reset();
    this.cutOpen.set(true);
  }

  /** Sin fondo: si ya hay recorte, se usa; si no, se elige qué recortar. */
  setCut(s: Sticker, on: boolean) {
    const m = this.store.mediaById(s.mediaId);
    if (on && !m?.cutoutEl) this.openCut(s.mediaId);
    else this.store.setStickerCut(s.id, on);
  }
  readonly stkDeg = computed(() => Math.round(((this.store.selectedSticker()?.rotation ?? 0) * 180) / Math.PI));
  private thumbs = new Map<string, string>();

  thumbOf(s: Sticker): string {
    const m = this.store.mediaById(s.mediaId);
    const el = s.cut && m?.cutoutEl ? m.cutoutEl : m?.el;
    return (el as HTMLImageElement | undefined)?.src ?? '';
  }

  addPhotos(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files?.length) this.store.addStickerFiles(input.files);
    input.value = '';
  }

  centerSticker(id: string) {
    const n = this.store.slides();
    const s = this.store.stickers().find((x) => x.id === id);
    if (!s) return;
    const slide = Math.min(n - 1, Math.floor(s.x * n));
    this.store.updateSticker(id, { x: n > 1 ? (slide + 0.5) / n : 0.5, y: 0.5 });
  }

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
