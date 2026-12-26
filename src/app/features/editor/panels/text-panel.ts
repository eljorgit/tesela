import { openPicker } from '../../../core/pick';
import { ChipSelect } from '../../../shared/chip-select';
import { Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { CutoutPicker } from './cutout-picker';
import { CropDialog } from './crop-dialog';
import { Layers } from './layers';
import { LAYER_SHAPES } from '../../../core/crop-shape';
import { STICKERS } from '../../../core/stickers';
import { HOLDERS } from '../../../core/holders';
import { defaultColors, editableTexts, holderDef, holderThumb, realThumb, stickerDef, thumbUrl } from '../../../core/decor';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { Sticker, TEXT_FONTS, TextStyle } from '../../../core/models';
import { ColorField } from '../../../shared/color-field';
import { tr } from '../../../core/i18n';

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
  imports: [ChipSelect, CutoutPicker, CropDialog, Layers, FormsModule, AppSlider, ColorField, DecimalPipe],
  template: `
    <app-cutout-picker #picker [(visible)]="cutOpen" [mediaId]="cutMedia()" target="sticker" />
    <input #photoInput type="file" accept="image/*,video/*" multiple hidden (change)="addPhotos($event)" />
    <input #holderInput type="file" accept="image/*,video/*" hidden (change)="setHolderFile($event)" />
    @if (mode() === 'layer') {
    @if (store.selectedSticker(); as s) {
      <div class="label-row">
        <div class="label">{{ s.kind === 'deco' ? 'Pegatina elegida' : s.kind === 'holder' ? 'Marco elegido' : isVideo(s) ? 'Vídeo elegido' : 'Foto elegida' }}</div>
        <div class="mini-actions">
          <button (click)="store.reorderSticker(s.id, 1)" [disabled]="!store.canStickerGo(s.id, 1)" aria-label="Delante" title="Delante"><i class="bi bi-front"></i></button>
          <button (click)="store.reorderSticker(s.id, -1)" [disabled]="!store.canStickerGo(s.id, -1)" aria-label="Detrás" title="Detrás"><i class="bi bi-back"></i></button>
          <button class="danger" (click)="store.removeSticker(s.id)" aria-label="Quitar" title="Quitar"><i class="bi bi-trash3"></i></button>
        </div>
      </div>
      @if (s.kind === 'holder') {
        @if (holderShine(s.decoId)) {
          <label class="switch-row">
            <input type="checkbox" [checked]="!s.plain" (change)="store.updateSticker(s.id, { plain: !$any($event.target).checked })" />
            <span>Brillo y sombras</span>
          </label>
        }
        <div class="sub-label">Foto o vídeo de dentro</div>
        @if (slotCount(s) > 1) {
          <div class="chips slot-chips">
            @for (n of slotList(s); track n) {
              <button class="chip" [class.active]="curSlot(s) === n" [attr.aria-pressed]="curSlot(s) === n" (click)="slot.set(n)">Hueco {{ n + 1 }}</button>
            }
          </div>
        }
        <div class="stk-list">
          <button class="stk-thumb clear" [class.active]="!slotMedia(s) && slotClear(s)" [attr.aria-pressed]="!slotMedia(s) && slotClear(s)" (click)="store.setHolderClear(s.id, curSlot(s))" title="Transparente" aria-label="Transparente">
            <i class="bi bi-transparency"></i>
          </button>
          @for (m of projectPhotos(); track m.id; let pi = $index) {
            <button class="stk-thumb" [class.active]="slotMedia(s) === m.id" [attr.aria-pressed]="slotMedia(s) === m.id" (click)="store.setHolderMedia(s.id, m.id, curSlot(s))" [attr.aria-label]="tr(m.kind === 'video' ? 'Usar el vídeo {}' : 'Usar la foto {}').replace('{}', '' + (pi + 1))" data-no-tr>
              <img [src]="m.thumb" alt="" style="object-fit: cover" />
              @if (m.kind === 'video') {
                <i class="bi bi-camera-video-fill stk-vid"></i>
              }
            </button>
          }
          <button class="stk-thumb add" (click)="holderTarget = s.id; pick(holderInput, remoteHolder(s.id))" aria-label="Otra foto"><i class="bi bi-plus-lg"></i></button>
        </div>
        @if (!slotMedia(s)) {
          <p class="hint">{{ !slotMedia(s) && slotClear(s) ? 'El hueco es transparente: se ve lo que hay debajo.' : 'Toca una de tus fotos, o «+» para poner otra.' }}</p>
        } @else {
          <div class="slider-row">
            <span>Zoom</span>
            <app-slider [min]="100" [max]="400" [step]="5" [ngModel]="Math.round((slotInner(s)?.z ?? 1) * 100)" (ngModelChange)="setInner(s, { z: $event / 100 })" />
            <b>{{ Math.round((slotInner(s)?.z ?? 1) * 100) }}%</b>
          </div>
          <div class="slider-row">
            <span>Horizontal</span>
            <app-slider [min]="-100" [max]="100" [step]="1" [ngModel]="Math.round((slotInner(s)?.x ?? 0) * 100)" (ngModelChange)="setInner(s, { x: $event / 100 })" />
            <b>{{ Math.round((slotInner(s)?.x ?? 0) * 100) }}</b>
          </div>
          <div class="slider-row">
            <span>Vertical</span>
            <app-slider [min]="-100" [max]="100" [step]="1" [ngModel]="Math.round((slotInner(s)?.y ?? 0) * 100)" (ngModelChange)="setInner(s, { y: $event / 100 })" />
            <b>{{ Math.round((slotInner(s)?.y ?? 0) * 100) }}</b>
            <button class="reset" [disabled]="!slotInner(s)" (click)="resetInner(s)" aria-label="Restablecer">
              <i class="bi bi-arrow-counterclockwise"></i>
            </button>
          </div>
        }
      }
      @if (s.kind === 'deco' || s.kind === 'holder') {
        @if (decoInfo(s); as info) {
          @for (t of info.texts; track $index) {
            <div class="sub-label">{{ info.texts.length > 1 ? 'Texto ' + ($index + 1) : 'Texto' }}</div>
            <input class="emoji-field" data-no-tr [attr.aria-label]="tr(info.texts.length > 1 ? 'Texto {}' : 'Texto').replace('{}', '' + ($index + 1))" [value]="s.texts?.[$index] ?? t" (input)="setLayerText(s, $index, $any($event.target).value)" />
          }
          @if (info.c1) {
            <div class="sub-label">Color</div>
            <app-color-field [value]="s.color || info.c1" (valueChange)="store.updateSticker(s.id, { color: $event })" />
          }
          @if (info.c2) {
            <div class="sub-label">Segundo color</div>
            <app-color-field [value]="s.color2 || info.c2" (valueChange)="store.updateSticker(s.id, { color2: $event })" />
          }
          @if (s.color || s.color2) {
            <div class="chips" style="margin-top: 8px">
              <button class="chip" (click)="store.updateSticker(s.id, { color: null, color2: null })"><i class="bi bi-arrow-counterclockwise"></i> Colores de serie</button>
            </div>
          }
        }
      } @else {
        @if (isVideo(s)) {
          <div class="sub-label">Forma</div>
        } @else {
        <div class="sub-label">Recorte y forma</div>
        <div class="chips">
          <button class="chip" (click)="cropOpen.set(true)"><i class="bi bi-crop"></i> Recortar</button>
          @if (s.crop) {
            <button class="chip" (click)="store.updateSticker(s.id, { crop: null })"><i class="bi bi-arrow-counterclockwise"></i> Sin recorte</button>
          }
        </div>
        }
        <app-chips style="margin-top: 8px" label="Forma" [options]="shapes" [value]="s.shape ?? 'rect'" (valueChange)="store.updateSticker(s.id, { shape: $event })" />
        <app-crop-dialog [(visible)]="cropOpen" [stickerId]="s.id" />
        @if (!isVideo(s)) {
        <div class="sub-label">Fondo</div>
        <app-chips label="Fondo de la foto" [options]="cutOptions" [value]="s.cut" (valueChange)="setCut(s, $event)" [disabled]="!!store.cutting()" />
        @if (s.cut) {
          <div class="chips" style="margin-top: 8px">
            <button class="chip" (click)="openCut(s.mediaId)"><i class="bi bi-hand-index"></i> Elegir qué recortar</button>
          </div>
        }
        }
      }
      <div class="slider-row">
        <span>Tamaño</span>
        <app-slider [min]="6" [max]="222" [valueText]="pctText" [ngModel]="pctOf(s.w)" (ngModelChange)="store.updateSticker(s.id, { w: Math.round($event * 10.8) })" />
        <b>{{ Math.round((s.w / 1080) * 100) }}%</b>
        <button class="reset" [disabled]="s.w === defaultW(s)" (click)="store.updateSticker(s.id, { w: defaultW(s) })" aria-label="Restablecer">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>
      <div class="slider-row">
        <span>Giro</span>
        <app-slider [min]="-180" [max]="180" [step]="1" [ngModel]="stkDeg()" (ngModelChange)="store.updateSticker(s.id, { rotation: ($event * Math.PI) / 180 })" />
        <b>{{ stkDeg() }}°</b>
        <button class="reset" [disabled]="stkDeg() === 0" (click)="store.updateSticker(s.id, { rotation: 0 })" aria-label="Restablecer">
          <i class="bi bi-arrow-counterclockwise"></i>
        </button>
      </div>
      <div class="chips">
        @if (s.kind !== 'deco' && !isVideo(s)) {
          <button class="chip" [class.active]="s.shadow" [attr.aria-pressed]="s.shadow" (click)="store.updateSticker(s.id, { shadow: !s.shadow })"><i class="bi bi-shadows"></i> Sombra</button>
        }
        <button class="chip" (click)="centerSticker(s.id)"><i class="bi bi-align-center"></i> Centrar</button>
        <!-- Para moverla sin arrastrar (teclado, o con precisión) -->
        <span class="nudge" role="group" aria-label="Mover la capa">
          <button class="chip" (click)="nudgeSticker(s.id, -1, 0)" aria-label="Mover a la izquierda" title="Mover a la izquierda"><i class="bi bi-arrow-left"></i></button>
          <button class="chip" (click)="nudgeSticker(s.id, 0, -1)" aria-label="Mover arriba" title="Mover arriba"><i class="bi bi-arrow-up"></i></button>
          <button class="chip" (click)="nudgeSticker(s.id, 0, 1)" aria-label="Mover abajo" title="Mover abajo"><i class="bi bi-arrow-down"></i></button>
          <button class="chip" (click)="nudgeSticker(s.id, 1, 0)" aria-label="Mover a la derecha" title="Mover a la derecha"><i class="bi bi-arrow-right"></i></button>
        </span>
      </div>
      @if (s.kind === 'holder') {
        <p class="hint">Arrástralo por donde quieras, incluso entre diapositivas de un carrusel. Pellízcalo para cambiar el tamaño o girarlo.</p>
      } @else {
        <p class="hint">Arrástrala por donde quieras, incluso entre diapositivas de un carrusel. Pellízcala para cambiar el tamaño o girarla.</p>
      }
    }

    } @else {

    <div class="tools five sticky-tools" #toolsRow>
      <button class="tool" data-track="add-text" (click)="closePanels(); store.addText()">
        <i [class]="store.texts().length ? 'bi bi-plus-lg' : 'bi bi-fonts'"></i><span>{{ store.texts().length ? 'Otro texto' : 'Texto' }}</span>
      </button>
      <button class="tool" data-track="add-emoji" [class.active]="emojiOpen()" [attr.aria-pressed]="emojiOpen()" (click)="decoOpen.set(null); toggleEmoji()">
        <i class="bi bi-emoji-smile"></i><span>Emoji</span>
      </button>
      <button class="tool" data-track="add-photo" (click)="closePanels(); pick(photoInput, remotePhotos)">
        <i [class]="hasPhotos() ? 'bi bi-plus-lg' : 'bi bi-image'"></i><span>{{ hasPhotos() ? 'Otra foto' : 'Foto' }}</span>
      </button>
      <button class="tool" data-track="add-sticker" [class.active]="decoOpen() === 'deco'" [attr.aria-pressed]="decoOpen() === 'deco'" (click)="toggleDeco('deco')">
        <i class="bi bi-star"></i><span>Pegatina</span>
      </button>
      <button class="tool" data-track="add-frame" [class.active]="decoOpen() === 'holder'" [attr.aria-pressed]="decoOpen() === 'holder'" (click)="toggleDeco('holder')">
        <i class="bi bi-phone"></i><span>Marco</span>
      </button>
    </div>

    @if (decoOpen() === 'deco') {
      <div class="emoji-tabs deco-tabs sticky-sub">
        <button class="chip" [class.active]="decoGroup() === ''" [attr.aria-pressed]="decoGroup() === ''" (click)="decoGroup.set(''); revealDeco()">Todos</button>
        @for (g of stickerGroups; track g) {
          <button class="chip" [class.active]="decoGroup() === g" [attr.aria-pressed]="decoGroup() === g" (click)="decoGroup.set(g); revealDeco()">{{ g }}</button>
        }
      </div>
      <div class="deco-grid">
        @for (d of groupStickers(); track d.id) {
          <button (click)="store.addDeco(d.id); decoOpen.set(null)" [attr.aria-label]="d.label" [title]="d.label">
            <img [src]="real()['sticker|' + d.id] ?? d.thumb" alt="" loading="lazy" />
          </button>
        }
      </div>
    }
    @if (decoOpen() === 'holder') {
      <p class="hint">Un marco con hueco: ponlo donde quieras y dentro va una foto o un vídeo.</p>
      <div class="deco-grid holders">
        @for (h of holders; track h.id) {
          <button (click)="store.addHolder(h.id); decoOpen.set(null)" [attr.aria-label]="h.label">
            <img [src]="real()['holder|' + h.id] ?? h.thumb" alt="" fetchpriority="high" [class.wait]="!loaded.has(h.id)" (load)="loaded.add(h.id)" (error)="loaded.add(h.id)" />
            <span>{{ h.label }}</span>
          </button>
        }
      </div>
    }


    @if (emojiOpen()) {
      <div class="emoji-box">
        <div class="sticky-sub stack">
        <div class="emoji-wrap">
        <input
          #emojiField
          class="emoji-field"
          type="text"
          inputmode="text"
          enterkeyhint="done"
          autocomplete="off"
          [placeholder]="emojiPlaceholder"
          (input)="onEmojiInput($event)"
          (compositionstart)="composing = true"
          (compositionend)="composing = false; onEmojiInput($event)"
          [attr.aria-describedby]="emojiWord() ? 'emoji-word' : null"
        />
        @if (shortcut.length) {
          <span class="kbd-hint" aria-hidden="true">
            @for (k of shortcut; track $index) {
              @if ($index) {
                <span class="plus">+</span>
              }
              <kbd>{{ k }}</kbd>
            }
          </span>
        }
        </div>
        @if (emojiWord()) {
          <p class="hint warn" id="emoji-word" role="status">Aquí solo van emojis (o elige uno de la lista). Para escribir palabras, usa «Texto».</p>
        }
        @if (!shortcut.length) {
          <p class="hint">{{ keyboardHint }}</p>
        }
        <div class="emoji-tabs">
          <button class="chip" [class.active]="emojiTab() === -1" [attr.aria-pressed]="emojiTab() === -1" (click)="setEmojiTab(-1)">Todos</button>
          @for (g of emojiGroups; track g.label; let i = $index) {
            <button class="chip" [class.active]="emojiTab() === i" [attr.aria-pressed]="emojiTab() === i" (click)="setEmojiTab(i)"><span data-no-tr>{{ first(g.list) }}</span> {{ g.label }}</button>
          }
        </div>
        </div>
        <div class="emoji-grid" data-no-tr>
          @for (e of shownEmojis(); track $index) {
            <button (click)="store.addEmoji(e); emojiOpen.set(false)" [attr.aria-label]="e">{{ e }}</button>
          }
        </div>
      </div>
    }

    @if (store.media().length) {
      <div class="label">Capas</div>
      <app-layers />
    }

    @if (!emojiOpen() && !decoOpen() && store.selectedText(); as t) {
      <div class="label-row">
        <div class="label">Texto elegido</div>
        <div class="mini-actions">
          <button (click)="store.duplicateText(t.id)" aria-label="Duplicar" title="Duplicar"><i class="bi bi-copy"></i></button>
          <button [disabled]="!store.canTextGo(t.id, 1)" (click)="store.reorderText(t.id, 1)" aria-label="Delante" title="Delante"><i class="bi bi-front"></i></button>
          <button [disabled]="!store.canTextGo(t.id, -1)" (click)="store.reorderText(t.id, -1)" aria-label="Detrás" title="Detrás"><i class="bi bi-back"></i></button>
          <button class="danger" (click)="store.removeText(t.id)" aria-label="Quitar" title="Quitar"><i class="bi bi-trash3"></i></button>
        </div>
      </div>
      <textarea
        class="text-input"
        rows="2"
        data-no-tr
        [attr.aria-label]="tr('Texto')"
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
            [class.active]="t.font === f.id" [attr.aria-pressed]="t.font === f.id"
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
      <app-chips label="Estilo del texto" [options]="styleOptions" [value]="t.style" (valueChange)="setStyle(t.id, $event)" />
      @if (t.style === 'box' || t.style === 'outline') {
        <div class="sub-label">{{ t.style === 'box' ? 'Color de la caja' : 'Color del contorno' }}</div>
        <app-color-field [value]="t.boxColor" (valueChange)="store.updateText(t.id, { boxColor: $event })" />
      }

      <div class="label">Alineación</div>
      <div class="chips">
        <button class="chip" [class.active]="t.align === 'left'" [attr.aria-pressed]="t.align === 'left'" (click)="store.updateText(t.id, { align: 'left' })" aria-label="Izquierda">
          <i class="bi bi-text-left"></i>
        </button>
        <button class="chip" [class.active]="t.align === 'center'" [attr.aria-pressed]="t.align === 'center'" (click)="store.updateText(t.id, { align: 'center' })" aria-label="Centro">
          <i class="bi bi-text-center"></i>
        </button>
        <button class="chip" [class.active]="t.align === 'right'" [attr.aria-pressed]="t.align === 'right'" (click)="store.updateText(t.id, { align: 'right' })" aria-label="Derecha">
          <i class="bi bi-text-right"></i>
        </button>
        <button class="chip" (click)="center(t.id)"><i class="bi bi-align-center"></i> Centrar en el lienzo</button>
        <!-- Mover con teclado (o a toques pequeños): cada pulsación, un 2 % del lienzo. -->
        <span class="nudge" role="group" aria-label="Mover el texto">
          <button class="chip" (click)="nudge(t.id, -1, 0)" aria-label="Mover a la izquierda" title="Mover a la izquierda"><i class="bi bi-arrow-left"></i></button>
          <button class="chip" (click)="nudge(t.id, 0, -1)" aria-label="Mover arriba" title="Mover arriba"><i class="bi bi-arrow-up"></i></button>
          <button class="chip" (click)="nudge(t.id, 0, 1)" aria-label="Mover abajo" title="Mover abajo"><i class="bi bi-arrow-down"></i></button>
          <button class="chip" (click)="nudge(t.id, 1, 0)" aria-label="Mover a la derecha" title="Mover a la derecha"><i class="bi bi-arrow-right"></i></button>
        </span>
      </div>

      <p class="hint">Arrastra el texto en el lienzo para moverlo y pellízcalo para cambiar el tamaño o girarlo. Se pega al centro.</p>
    } @else if (store.selectedSticker()) {
      <!-- foto elegida: sus controles van arriba -->
    } @else if (!store.texts().length && !store.stickers().length) {
      <p class="hint">
        Añade títulos, emojis o fotos libres encima del collage (también sin fondo, para recortar a una persona).
        @if (store.isPost() && store.slides() > 1) {
          <span>En un carrusel, un texto puede cruzar de una diapositiva a otra.</span>
        }
      </p>
    } @else {
      <p class="hint">Toca un texto o una foto del lienzo para editarla.</p>
    }
    }
  `,
  styleUrl: './panels.scss',
})
export class TextPanel {
  readonly tr = tr;
  readonly pick = openPicker;
  /** La fila de herramientas se queda arriba; lo de debajo (categorías) se pega justo debajo. */
  private toolsRow = viewChild<ElementRef<HTMLElement>>('toolsRow');
  private host = inject(ElementRef<HTMLElement>);
  private toolsRo = new ResizeObserver(() => {
    const h = this.toolsRow()?.nativeElement.offsetHeight ?? 0;
    this.host.nativeElement.style.setProperty('--tools-h', `${h}px`);
  });
  private toolsWatch = effect(() => {
    const el = this.toolsRow()?.nativeElement;
    this.toolsRo.disconnect();
    if (el) this.toolsRo.observe(el);
  });
  /** «Desde otro dispositivo» para la foto de dentro de un marco (en el hueco elegido). */
  remoteHolder(id: string) {
    return () =>
      this.store.receiveInto((files) => {
        const st = this.store.stickers().find((x) => x.id === id);
        if (files[0]) this.store.setHolderFile(id, files[0], st ? this.curSlot(st) : 0);
      });
  }
  readonly remotePhotos = () => this.store.receiveInto((files) => this.store.addStickerFiles(files.filter((f) => /^(image|video)\//.test(f.type))));
  readonly store = inject(EditorStore);
  readonly fonts = TEXT_FONTS;
  /** Miniaturas de marcos ya cargadas (mientras tanto, la casilla late: se ve que está cargando). */
  readonly loaded = new Set<string>();
  /** Miniaturas pintadas con sus propias letras (las de texto), en cuanto están listas. */
  readonly real = signal<Record<string, string>>({});
  private realAsked = new Set<string>();
  private realFill = effect(() => {
    const open = this.decoOpen();
    if (open !== 'deco' && open !== 'holder') return;
    const kind = open === 'deco' ? 'sticker' : 'holder';
    const ids = open === 'deco' ? this.stickerItems.map((d) => d.id) : this.holders.map((h) => h.id);
    for (const id of ids) {
      const key = kind + '|' + id;
      if (this.realAsked.has(key)) continue;
      this.realAsked.add(key);
      void realThumb(kind, id).then((url) => (url ? this.real.update((r) => ({ ...r, [key]: url })) : this.realAsked.delete(key)));
    }
  });
  /** El tamaño se maneja en % (lo mismo que se ve y lo que lee el lector de pantalla). */
  nudge(id: string, dx: number, dy: number) {
    const t = this.store.texts().find((x) => x.id === id);
    if (!t) return;
    const c = (v: number) => Math.min(1, Math.max(0, Math.round((v) * 1000) / 1000));
    this.store.updateText(id, { x: c(t.x + dx * 0.02), y: c(t.y + dy * 0.02) });
  }

  readonly pctText = (p: number) => `${Math.round(p)} %`;
  pctOf(w: number) {
    return Math.round((w / 1080) * 100);
  }
  readonly emojiGroups = EMOJI_GROUPS;
  /** -1: todos los emojis juntos. */
  readonly emojiTab = signal(-1);
  readonly shownEmojis = computed(() =>
    this.emojiTab() < 0 ? EMOJI_GROUPS.flatMap((g) => splitEmojis(g.list)) : splitEmojis(EMOJI_GROUPS[this.emojiTab()].list),
  );
  /** Atajo del sistema para abrir los emojis, dibujado como teclas. */
  readonly shortcut: string[] = /Mac/.test(navigator.platform) ? ['Ctrl', '⌘', 'Espacio'] : /Win/.test(navigator.platform) ? ['⊞ Win', '.'] : [];
  readonly emojiField = viewChild<ElementRef<HTMLInputElement>>('emojiField');
  /** En el propio cuadro: cómo abrir los emojis del sistema en cada dispositivo. */
  readonly emojiPlaceholder = /Mac|Win/.test(navigator.platform) ? 'Escribe un emoji' : 'Toca y elige en el teclado de emojis 😀';
  /** En el ordenador, cómo abrir el selector de emojis del sistema. */
  readonly keyboardHint = /Mac/.test(navigator.platform)
    ? 'En Mac: Ctrl + Cmd + Espacio dentro del cuadro.'
    : /Win/.test(navigator.platform)
      ? 'En Windows: tecla Windows + . (punto) dentro del cuadro.'
      : 'En el móvil se abre el teclado: cambia a la pestaña de emojis.';

  first(list: string) {
    return splitEmojis(list)[0] ?? '';
  }

  /** Al cambiar de grupo también se ve desde su primera fila. */
  setEmojiTab(i: number) {
    this.emojiTab.set(i);
    setTimeout(() => (this.emojiField()?.nativeElement.closest('.panel') as HTMLElement | null)?.scrollTo({ top: 0 }));
  }

  toggleEmoji() {
    this.emojiOpen.set(!this.emojiOpen());
    // Se ve desde la primera fila, aunque el panel estuviera bajado.
    if (this.emojiOpen()) setTimeout(() => (this.emojiField()?.nativeElement.closest('.panel') as HTMLElement | null)?.scrollTo({ top: 0 }));
    // Con el cuadro enfocado se abre el teclado del móvil (de ahí, a la pestaña de emojis).
    if (this.emojiOpen()) setTimeout(() => this.emojiField()?.nativeElement.focus(), 50);
  }

  /** El panel de emojis de Windows (Win + .) y algunos teclados escriben como un IME: mientras
   * dura la composición no se toca el campo, o al vaciarlo el sistema vuelve a escribir el emoji. */
  composing = false;
  onEmojiInput(e: Event) {
    if (this.composing || (e as InputEvent).isComposing) return;
    const el = e.target as HTMLInputElement;
    const found = splitEmojis(el.value);
    // Una palabra no es un emoji: se dice, en vez de no hacer nada.
    this.emojiWord.set(!found.length && /\p{L}|\p{N}/u.test(el.value));
    if (!found.length) return;
    for (const em of found) this.store.addEmoji(em);
    el.value = '';
    el.blur();
    this.emojiOpen.set(false);
  }
  readonly emojiOpen = signal(false);
  readonly emojiWord = signal(false);
  readonly allFonts = signal(false);
  /** Una cosa u otra: al elegir un texto o una foto, se cierra la sección de emojis. */
  private readonly closeEmojiOnSelect = effect(() => {
    if (this.store.selectedTextId() || this.store.selectedStickerId()) untracked(() => this.closePanels());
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
    { label: 'Quitar el fondo', value: true, icon: 'bi-scissors' },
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

  // ---- Pegatinas y marcos ----
  readonly decoOpen = signal<'deco' | 'holder' | null>(null);
  /** 'layer': solo los ajustes de lo elegido encima (en la pestaña Selección). */
  readonly mode = input<'all' | 'layer'>('all');
  readonly cropOpen = signal(false);
  /** Lo que pide el menú contextual (clic derecho): abrir recortar o quitar fondo. */
  private readonly onRequest = effect(() => {
    const r = this.store.openRequest();
    if (!r || this.mode() !== 'layer') return;
    const s = untracked(() => this.store.selectedSticker());
    if (!s || s.id !== r.id) return;
    untracked(() => {
      if (r.what === 'crop') this.cropOpen.set(true);
      else this.openCut(s.mediaId);
      this.store.openRequest.set(null);
    });
  });
  /** Hueco elegido en marcos con varios huecos. */
  readonly slot = this.store.holderSlot;
  slotCount(s: Sticker) {
    return 1 + (holderDef(s.decoId!)?.holes?.length ?? 0);
  }
  slotList(s: Sticker) {
    return Array.from({ length: this.slotCount(s) }, (_, i) => i);
  }
  curSlot(s: Sticker) {
    return Math.min(this.slot(), this.slotCount(s) - 1);
  }
  /** Si el hueco elegido está transparente. */
  slotClear(s: Sticker) {
    const i = this.curSlot(s);
    return !!(i ? s.extra?.[i - 1]?.clear : s.clear);
  }
  slotMedia(s: Sticker) {
    const i = this.curSlot(s);
    return i ? (s.extra?.[i - 1]?.mediaId ?? '') : s.mediaId;
  }
  slotInner(s: Sticker) {
    const i = this.curSlot(s);
    return i ? s.extra?.[i - 1]?.inner : s.inner;
  }
  resetInner(s: Sticker) {
    const i = this.curSlot(s);
    if (i) this.store.setSlot(s.id, i, { inner: null });
    else this.store.updateSticker(s.id, { inner: null });
  }
  setInner(s: Sticker, p: Partial<{ x: number; y: number; z: number }>) {
    const i = this.curSlot(s);
    const inner = { x: 0, y: 0, z: 1, ...(this.slotInner(s) ?? {}), ...p };
    if (i) return this.store.setSlot(s.id, i, { inner });
    this.store.updateSticker(s.id, { inner });
  }
  /** Tamaño con el que se pone cada cosa encima. */
  isVideo(s: Sticker) {
    return this.store.renderMedia().some((m) => m.id === s.mediaId && m.kind === 'video');
  }

  defaultW(s: Sticker) {
    return s.kind === 'deco' ? 300 : s.kind === 'holder' ? this.store.holderStartW(s.decoId!) : Math.round(Math.min(720, 600 * Math.min(1.4, this.aspectOf(s))));
  }
  private aspectOf(s: Sticker) {
    const m = this.store.mediaById(s.mediaId);
    return m ? m.width / m.height : 1;
  }
  readonly shapes = LAYER_SHAPES;
  readonly stickerGroups = [...new Set(STICKERS.map((s) => s.group))];
  /** '' = todas las pegatinas. */
  readonly decoGroup = signal('');
  private readonly stickerItems = STICKERS.map((s) => ({ ...s, thumb: thumbUrl(s.svg) }));
  readonly groupStickers = computed(() => (this.decoGroup() ? this.stickerItems.filter((s) => s.group === this.decoGroup()) : this.stickerItems));
  holderShine(id?: string) {
    return !!(id && holderDef(id)?.shine);
  }

  /** Primero los marcos realistas (las cámaras delante), luego los dibujados. */
  readonly holders = [...HOLDERS]
    .map((h, i) => ({ h, i, rank: h.img ? (/camera|compact|mirrorless|film/.test(h.id) ? 0 : 1) : 2 }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(({ h }) => ({ id: h.id, label: h.label, thumb: holderThumb(h) }));
  readonly hasPhotos = computed(() => this.store.stickers().some((s) => !s.kind || s.kind === 'photo'));
  readonly projectPhotos = computed(() => {
    this.store.version();
    return this.store.media();
  });
  holderTarget = '';
  private infoCache = new Map<string, { texts: string[]; c1: string | null; c2: string | null }>();

  toggleDeco(k: 'deco' | 'holder') {
    this.emojiOpen.set(false);
    this.decoOpen.set(this.decoOpen() === k ? null : k);
    // Con el panel bajado (p. ej. escribiendo un texto), la lista se abre arriba: se lleva a la vista.
    if (this.decoOpen()) this.revealDeco();
  }

  /** Lleva el principio de la lista de pegatinas o marcos justo debajo de los botones fijos de arriba. */
  revealDeco() {
    setTimeout(() => {
      const grid = document.querySelector('app-text-panel .deco-grid') as HTMLElement | null;
      const panel = grid?.closest('.panel') as HTMLElement | null;
      if (!grid || !panel) return;
      const fixed = [...panel.querySelectorAll<HTMLElement>('.sticky-tools, .sticky-sub')].reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), panel.getBoundingClientRect().top);
      const top = grid.getBoundingClientRect().top;
      const bottom = panel.getBoundingClientRect().bottom;
      if (top < fixed + 4 || top > bottom - 120) panel.scrollBy({ top: top - fixed - 8 });
    }, 30);
  }

  closePanels() {
    this.emojiOpen.set(false);
    this.decoOpen.set(null);
  }

  /** Textos y colores de serie de una pegatina o un marco. */
  decoInfo(s: Sticker) {
    const key = s.kind + ':' + s.decoId;
    let info = this.infoCache.get(key);
    if (!info) {
      const svg = s.kind === 'deco' ? (stickerDef(s.decoId!)?.svg ?? '') : `<svg>${holderDef(s.decoId!)?.body ?? ''}</svg>`;
      const [c1, c2] = defaultColors(svg);
      info = { texts: editableTexts(svg), c1, c2 };
      this.infoCache.set(key, info);
    }
    return info;
  }

  setLayerText(s: Sticker, i: number, v: string) {
    const n = this.decoInfo(s).texts.length;
    const texts = Array.from({ length: n }, (_, j) => (j === i ? v : (s.texts?.[j] ?? null)));
    this.store.updateSticker(s.id, { texts });
  }

  setHolderFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    const target = this.holderTarget || this.store.selectedStickerId();
    const st = this.store.stickers().find((x) => x.id === target);
    if (f && target) this.store.setHolderFile(target, f, st ? this.curSlot(st) : 0);
    input.value = '';
  }

  thumbOf(s: Sticker): string {
    if (s.kind === 'deco') return thumbUrl(stickerDef(s.decoId!)?.svg ?? '');
    if (s.kind === 'holder') {
      const h = holderDef(s.decoId!);
      return h ? holderThumb(h) : '';
    }
    const m = this.store.mediaById(s.mediaId);
    const el = s.cut && m?.cutoutEl ? m.cutoutEl : m?.el;
    return (el as HTMLImageElement | undefined)?.src ?? '';
  }

  addPhotos(e: Event) {
    const input = e.target as HTMLInputElement;
    if (input.files?.length) this.store.addStickerFiles(input.files);
    input.value = '';
  }

  nudgeSticker(id: string, dx: number, dy: number) {
    const s = this.store.stickers().find((x) => x.id === id);
    if (!s) return;
    const c = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
    this.store.updateSticker(id, { x: c(s.x + (dx * 0.02) / this.store.slides()), y: c(s.y + dy * 0.02) });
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
