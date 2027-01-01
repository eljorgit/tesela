import { TranslatePipe } from '@ngx-translate/core';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';
import { MediaItem } from '../../../core/models';
import { PhotoInfo, analyzePhotos, findDuplicates, groupBySimilarity } from '../../../core/similar';
import { tr } from '../../../core/i18n';

interface Row {
  item: MediaItem;
  story: number;
}

/**
 * Organizador: todas las fotos y vídeos del proyecto en una cuadrícula. Seleccionas una o
 * varias y eliges con un toque a qué historia van. También reparte automáticamente.
 */
@Component({
  selector: 'app-organizer',
  imports: [TranslatePipe, FormsModule, Button, Dialog],
  template: `
    <p-dialog
      [header]="(store.isPost() ? 'ORGANIZER.ORGANIZE_POSTS' : 'ORGANIZER.ORGANIZE_STORIES') | translate"
      [visible]="store.organizerOpen()"
      (visibleChange)="!$event && close()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [focusOnShow]="false"
      [style]="{ width: 'min(640px, 100vw)', height: 'min(100dvh, 900px)', maxHeight: '100dvh' }"
      [contentStyle]="{ display: 'flex', flexDirection: 'column', gap: '12px', minHeight: '0' }"
      styleClass="organizer-dialog"
    >
      <span class="muted">{{ (store.isPost() ? (storyCount() === 1 ? 'ORGANIZER.FILES_POST' : 'ORGANIZER.FILES_POSTS') : storyCount() === 1 ? 'ORGANIZER.FILES_STORY' : 'ORGANIZER.FILES_STORIES') | translate: { p1: ((rows().length === 1 ? 'COMMON.FILE' : 'COMMON.FILES') | translate: { p1: rows().length }), p2: storyCount() } }}</span>

      <!-- Repetidas: se buscan solas al abrir (en el dispositivo) -->
      @if (analyzing()) {
        <div class="dup-box muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'ORGANIZER.LOOKING_FOR_DUPLICATE_PHOTOS' | translate: { p1: analyzing() } }}</div>
      } @else if (dupCount()) {
        <div class="dup-box">
          <div>
            <b><i class="bi bi-files"></i> {{ (dupCount() === 1 ? 'ORGANIZER.DUPLICATE_PHOTO' : 'ORGANIZER.DUPLICATE_PHOTOS') | translate: { p1: dupCount() } }}</b>
            <span class="muted">{{ 'ORGANIZER.FROM_EACH_GROUP_OF_NEAR_IDENTICAL' | translate }}<i class="bi bi-star-fill"></i>).</span>
          </div>
          <p-button [label]="'ORGANIZER.REMOVE_DUPLICATES' | translate" icon="bi bi-trash3" size="small" (onClick)="removeDuplicates()" />
        </div>
      } @else if (analyzed() && removedDup()) {
        <div class="dup-box muted"><i class="bi bi-check2-circle"></i> {{ 'ORGANIZER.DUPLICATES_REMOVED_APPLIED_WHEN_YOU_TAP' | translate: { p1: removedDup() } }}</div>
      }

      <div class="auto-box">
        <button class="auto-title" (click)="autoOpen.set(!autoOpen())" [attr.aria-expanded]="autoOpen()">
          <span>{{ 'ORGANIZER.AUTOMATIC_SPLIT' | translate }}</span>
          <i [class]="autoOpen() ? 'bi bi-chevron-up' : 'bi bi-chevron-down'"></i>
        </button>
        @if (autoOpen()) {
        <div class="modes" role="radiogroup" [attr.aria-label]="'ORGANIZER.HOW_TO_SPLIT' | translate" (keydown)="modeKey($event)">
          <button role="radio" [attr.aria-checked]="mode() === 'count'" [attr.tabindex]="mode() === 'count' ? 0 : -1" [class.on]="mode() === 'count'" (click)="mode.set('count')">
            {{ store.isPost() ? ('ORGANIZER.HOW_MANY_POSTS' | translate) : ('ORGANIZER.HOW_MANY_STORIES' | translate) }}
          </button>
          <button role="radio" [attr.aria-checked]="mode() === 'per'" [attr.tabindex]="mode() === 'per' ? 0 : -1" [class.on]="mode() === 'per'" (click)="mode.set('per')">
            {{ (store.isPost() ? 'ORGANIZER.PHOTOS_PER_POST' : 'ORGANIZER.PHOTOS_PER_STORY') | translate }}
          </button>
        </div>
        <div class="step">
          <button [attr.aria-label]="'COMMON.FEWER' | translate" [disabled]="value() <= minValue()" (click)="bump(-1)"><i class="bi bi-dash"></i></button>
          <b>{{ value() }}</b>
          <button [attr.aria-label]="'COMMON.MORE' | translate" [disabled]="value() >= maxValue()" (click)="bump(1)"><i class="bi bi-plus"></i></button>
          <span class="muted">{{ mode() === 'count' ? (value() === 1 ? store.unit() : store.units()) : ((value() === 1 ? (store.isPost() ? 'ORGANIZER.PHOTO_IN_EACH_2' : 'ORGANIZER.PHOTO_IN_EACH') : store.isPost() ? 'ORGANIZER.PHOTOS_IN_EACH_2' : 'ORGANIZER.PHOTOS_IN_EACH') | translate) }}</span>
        </div>
        <label class="similar">
          <input type="checkbox" [checked]="bySimilar()" (change)="bySimilar.set($any($event.target).checked)" />
          <span>{{ 'ORGANIZER.GROUP_SIMILAR_ONES' | translate }}</span>
          <span class="muted">{{ 'ORGANIZER.BEACH_WITH_BEACH_FOOD_WITH_FOOD' | translate }}</span>
        </label>
        <div class="preview">
          <span class="muted">
            @if (bySimilar() && !analyzed() && rows().length > 1) {
              <span>{{ tr('ORGANIZER.CHECKING_WHICH_ONES_LOOK_ALIKE') }}</span>
            } @else {
              <span>{{ tr('ORGANIZER.RESULT', { p1: shownPreview().join(' · ') }) }}</span>
            }
          </span>
          <p-button [label]="'ORGANIZER.APPLY' | translate" size="small" [loading]="waitingAuto()" (onClick)="applyAuto()" />
        </div>
        }
      </div>

      <!-- Una sección por historia o post, con sus fotos: se ve de un vistazo qué va en cada una -->
      <div class="groups">
        @for (s of storyIdx(); track s) {
          <section class="group" [style.--c]="color(s)">
            <header>
              <span class="dot"></span>
              <b>{{ store.isPost() ? 'Post' : ('COMMON.STORY' | translate) }} {{ s + 1 }}</b>
              <span class="count" [class.full]="countOf(s) > max">
                {{ (countOf(s) === 1 ? 'COMMON.FILE' : 'COMMON.FILES') | translate: { p1: countOf(s) } }}{{ countOf(s) > max ? ('ORGANIZER.MAX' | translate: { p1: max }) : '' }}
              </span>
            </header>
            <div class="grid">
              @for (r of rowsOf(s); track r.item.id) {
                <button
                  class="ph"
                  [class.sel]="selected().has(r.item.id)"
                  [attr.aria-pressed]="selected().has(r.item.id)"
                  [attr.aria-label]="phLabel(r.item, $index, s)"
                  [attr.data-ph]="r.item.id"
                  (click)="toggle(r.item.id)"
                >
                  <img [src]="r.item.thumb" alt="" loading="lazy" />
                  @if (r.item.kind === 'video') {
                    <i class="bi bi-camera-video-fill vid"></i>
                  }
                  @if (dupBest().has(r.item.id)) {
                    <i class="bi bi-star-fill best" [title]="'ORGANIZER.THE_SHARPEST_2' | translate"></i>
                  } @else if (dupExtra().has(r.item.id)) {
                    <span class="dup-tag">{{ 'ORGANIZER.DUPLICATE_2' | translate }}</span>
                  }
                  @if (selected().has(r.item.id)) {
                    <i class="bi bi-check-circle-fill check"></i>
                  }
                </button>
              }
              @if (!countOf(s)) {
                <span class="muted empty">{{ (store.isPost() ? 'ORGANIZER.EMPTY_2' : 'ORGANIZER.EMPTY') | translate }}</span>
              }
            </div>
          </section>
        }
      </div>

      <div class="bar">
        @if (selected().size) {
          <span class="muted">{{ (selected().size === 1 ? 'ORGANIZER.SELECTED_MOVE_TO' : 'ORGANIZER.SELECTED_MOVE_TO_2') | translate: { p1: selected().size } }}</span>
          <div class="targets">
            @for (s of storyIdx(); track s) {
              <button class="tgt" [style.--c]="color(s)" (click)="moveTo(s)">{{ s + 1 }}</button>
            }
            <button class="tgt new" (click)="moveTo(storyCount())"><i class="bi bi-plus-lg"></i> {{ (store.isPost() ? 'ORGANIZER.NEW_2' : 'ORGANIZER.NEW') | translate }}</button>
          </div>
        } @else {
          <span class="muted">{{ (store.isPost() ? 'ORGANIZER.BY_HAND_TAP_PHOTOS_AND_CHOOSE_2' : 'ORGANIZER.BY_HAND_TAP_PHOTOS_AND_CHOOSE') | translate }}</span>
        }
      </div>

      <ng-template #footer>
        <p-button [label]="'COMMON.CANCEL' | translate" severity="secondary" [text]="true" (onClick)="close()" />
        <p-button [label]="'COMMON.DONE' | translate" icon="bi bi-check-lg" [disabled]="overfull()" (onClick)="apply()" />
      </ng-template>
    </p-dialog>
  `,
  styles: `
    .dup-box.muted {
      justify-content: flex-start;
    }
    .dup-box {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: 12px;
      font-size: 13px;
      div {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .muted {
        font-size: 12px;
      }
    }
    .similar {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      flex-wrap: wrap;
      cursor: pointer;
      .muted {
        font-size: 12px;
        flex-basis: 100%;
        padding-left: 46px;
        margin-top: -4px;
      }
    }
    .best {
      position: absolute;
      left: 4px;
      top: 4px;
      color: #ffd166;
      font-size: 13px;
      text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7);
    }
    .dup-tag {
      position: absolute;
      left: 3px;
      bottom: 3px;
      font-size: 9px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 6px;
      background: rgba(0, 0, 0, 0.75);
      color: #fff;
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
    .auto-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: 12px;
    }
    .auto-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      background: none;
      border: 0;
      padding: 0;
      cursor: pointer;
    }
    .modes {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .modes button {
      font: inherit;
      font-size: 13px;
      padding: 7px 8px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .modes button.on {
      border-color: var(--text);
      color: var(--text);
      background: rgba(255, 255, 255, 0.05);
    }
    .step {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .step button {
      border: 1px solid var(--line);
      background: transparent;
      color: var(--text);
      border-radius: 999px;
      padding: 3px 10px;
      cursor: pointer;
    }
    .step button:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .step b {
      min-width: 1.4em;
      text-align: center;
      font-size: 16px;
    }
    .preview {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
    }
    .auto {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .muted {
      color: var(--muted);
      font-size: 13px;
    }
    .groups {
      flex: 1 1 auto;
      min-height: 140px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-right: 2px;
    }
    .group header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      font-size: 13px;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--c);
      flex: none;
    }
    .count {
      color: var(--muted);
      &.full {
        color: #fca5a5;
      }
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(58px, 1fr));
      gap: 6px;
    }
    .empty {
      grid-column: 1 / -1;
      padding: 8px 0;
    }
    /* Cuadrado con padding (más fiable que aspect-ratio dentro de una lista que hace scroll). */
    .ph {
      position: relative;
      width: 100%;
      height: 0;
      padding: 0 0 100%;
      border: 2px solid var(--c);
      border-radius: 10px;
      overflow: hidden;
      background: #000;
      cursor: pointer;
      img {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      &.sel img {
        opacity: 0.55;
      }
    }
    .badge {
      position: absolute;
      left: 4px;
      top: 4px;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--c);
      color: #0b0b0d;
      font-size: 11px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .vid {
      position: absolute;
      right: 5px;
      bottom: 4px;
      font-size: 11px;
      color: #fff;
      text-shadow: 0 0 3px #000;
    }
    .check {
      position: absolute;
      right: 5px;
      top: 4px;
      font-size: 18px;
      color: #fff;
      text-shadow: 0 0 4px #000;
    }
    .bar {
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-top: 1px solid var(--line);
      padding-top: 10px;
    }
    .targets {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tgt {
      font: inherit;
      font-weight: 600;
      min-width: 44px;
      height: 40px;
      padding: 0 12px;
      border-radius: 10px;
      border: 2px solid var(--c);
      background: transparent;
      color: var(--text);
      cursor: pointer;
      &.new {
        --c: var(--line);
        font-weight: 500;
      }
    }
  `,
})
export class Organizer {
  readonly store = inject(EditorStore);
  get max() {
    return this.store.maxMedia();
  }
  readonly rows = signal<Row[]>([]);
  readonly selected = signal<Set<string>>(new Set());
  readonly per = signal(5);
  /** El reparto automático se despliega solo si aún es una sola historia (para dejar sitio a las fotos). */
  readonly autoOpen = signal(true);
  readonly parts = signal(2);
  /** Reparto automático: por número de historias o por fotos en cada una. */
  readonly mode = signal<'count' | 'per'>('count');
  readonly value = computed(() => (this.mode() === 'count' ? this.parts() : this.per()));
  readonly minValue = computed(() => 1);
  readonly maxValue = computed(() => (this.mode() === 'count' ? Math.max(1, this.rows().length) : this.store.maxMedia()));
  /** Cuántas fotos tendría cada una con el reparto elegido. */
  readonly preview = computed(() => {
    const n = this.rows().length;
    if (!n) return [];
    if (this.mode() === 'per') {
      const p = this.per();
      return Array.from({ length: Math.ceil(n / p) }, (_, i) => Math.min(p, n - i * p));
    }
    const k = Math.min(this.parts(), n);
    return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  });

  /** Lo que de verdad saldrá al aplicar: con «Juntar las parecidas», el reparto por parecido. */
  readonly shownPreview = computed(() => {
    const n = this.rows().length;
    if (this.bySimilar() && this.analyzed() && n > 1) {
      const infos = this.rows().map((r) => this.infos.get(r.item.id));
      if (infos.every(Boolean)) {
        const k = this.mode() === 'count' ? Math.min(this.parts(), n) : Math.ceil(n / this.per());
        const cap = this.mode() === 'count' ? this.store.maxMedia() : this.per();
        const g = groupBySimilarity(infos as PhotoInfo[], k, cap);
        const counts = Array.from({ length: Math.max(...g) + 1 }, (_, i) => g.filter((x) => x === i).length);
        return counts.filter((c) => c > 0);
      }
    }
    return this.preview();
  });
  readonly tr = tr;

  // ---- Repetidas y parecidas ----
  readonly analyzing = signal('');
  readonly analyzed = signal(false);
  private infos = new Map<string, PhotoInfo>();
  private model = false;
  readonly dupGroups = signal<string[][]>([]);
  readonly removedDup = signal(0);
  readonly bySimilar = signal(true);
  readonly dupBest = computed(() => new Set(this.dupGroups().map((g) => g[0])));
  readonly dupExtra = computed(() => new Set(this.dupGroups().flatMap((g) => g.slice(1))));
  readonly dupCount = computed(() => this.dupExtra().size);

  private async analyze() {
    const items = this.rows().map((r) => r.item);
    if (items.length < 2) return;
    this.analyzed.set(false);
    this.analyzing.set('');
    try {
      const { infos, model } = await analyzePhotos(items, (d, t) => this.analyzing.set(t > 6 ? `${d}/${t}` : ' '));
      this.model = model;
      this.infos = new Map(infos.map((i) => [i.id, i]));
      const kinds = new Map(items.map((m) => [m.id, m.kind]));
      this.dupGroups.set(findDuplicates(infos, kinds, model));
    } finally {
      this.analyzing.set('');
      this.analyzed.set(true);
    }
  }

  /** Flechas en «Cuántas / Fotos en cada»: cambian de opción, como un grupo de opciones. */
  modeKey(e: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    this.mode.set(this.mode() === 'count' ? 'per' : 'count');
    const btns = (e.currentTarget as HTMLElement).querySelectorAll('button');
    setTimeout(() => (btns[this.mode() === 'count' ? 0 : 1] as HTMLElement).focus());
  }

  removeDuplicates() {
    // El foco va al primer botón del reparto (el de «Quitar repetidas» desaparece).
    setTimeout(() => (document.querySelector('app-organizer .auto-title, app-organizer .modes button') as HTMLElement | null)?.focus(), 30);
    const extra = this.dupExtra();
    this.rows.update((rows) => rows.filter((r) => !extra.has(r.item.id)));
    this.removedDup.set(extra.size);
    this.dupGroups.set([]);
    this.compact();
    this.selected.set(new Set());
  }

  /** Reparto por parecido en k grupos (cada uno, en el orden en que estaban). */
  private splitSimilar(k: number, cap: number) {
    const rows = this.rows();
    const infos = rows.map((r) => this.infos.get(r.item.id));
    if (infos.some((i) => !i)) return false;
    const groups = groupBySimilarity(infos as PhotoInfo[], k, cap);
    const tagged = rows.map((r, i) => ({ ...r, story: groups[i] }));
    // Ordenadas por grupo (estable): así cada historia sale junta en la lista.
    this.rows.set([...tagged].sort((a, b) => a.story - b.story));
    this.selected.set(new Set());
    return true;
  }

  bump(d: number) {
    const v = Math.max(this.minValue(), Math.min(this.maxValue(), this.value() + d));
    if (this.mode() === 'count') this.parts.set(v);
    else this.per.set(v);
  }

  /** «Aplicar» pulsado mientras aún se miran las parecidas: se aplica en cuanto se sepa. */
  readonly waitingAuto = signal(false);

  applyAuto() {
    const n = this.rows().length;
    if (this.bySimilar() && !this.analyzed() && n > 1) {
      this.waitingAuto.set(true);
      return;
    }
    this.waitingAuto.set(false);
    if (this.bySimilar() && this.analyzed()) {
      const k = this.mode() === 'count' ? Math.min(this.parts(), n) : Math.ceil(n / this.per());
      const cap = this.mode() === 'count' ? this.store.maxMedia() : this.per();
      if (this.splitSimilar(k, cap)) return;
    }
    if (this.mode() === 'count') this.split();
    else this.distribute();
  }

  readonly storyCount = computed(() => Math.max(1, ...this.rows().map((r) => r.story + 1)));
  readonly storyIdx = computed(() => Array.from({ length: this.storyCount() }, (_, i) => i));
  readonly overfull = computed(() => this.storyIdx().some((s) => this.countOf(s) > this.store.maxMedia()));

  private palette = ['#f4f4f5', '#ffb703', '#06d6a0', '#4cc9f0', '#ff4d6d', '#c77dff', '#f4a261', '#90be6d', '#e9c46a', '#a0c4ff'];

  constructor() {
    effect(() => {
      // Se aplica en cuanto se sepa cuáles se parecen, o ya mismo si se quita «Juntar las parecidas».
      if (this.waitingAuto() && (this.analyzed() || !this.bySimilar()))
        untracked(() => {
          this.applyAuto();
          if (this.doneAfterAuto) {
            this.doneAfterAuto = false;
            this.apply();
          }
        });
    });
    // Se carga en cuanto se abre (antes, al terminar de aparecer: el primer instante salían
    // las cifras de la vez anterior o «0 archivos»).
    effect(() => {
      if (this.store.organizerOpen()) untracked(() => this.load());
    });
    // Si se abre con un archivo preseleccionado (desde la pestaña Celda).
    effect(() => {
      if (this.store.organizerOpen() && this.store.organizerPreselect()) {
        this.selected.set(new Set([this.store.organizerPreselect()!]));
      }
    });
  }

  color(s: number) {
    return this.palette[s % this.palette.length];
  }

  countOf(s: number) {
    return this.rows().filter((r) => r.story === s).length;
  }

  load() {
    this.rows.set(this.store.allItems());
    this.parts.set(Math.max(2, Math.min(3, this.rows().length)));
    this.autoOpen.set(this.storyCount() <= 1);
    const pre = this.store.organizerPreselect();
    this.selected.set(pre ? new Set([pre]) : new Set());
    this.removedDup.set(0);
    this.dupGroups.set([]);
    this.analyze();
  }

  rowsOf(s: number) {
    return this.rows().filter((r) => r.story === s);
  }

  /** «Foto 3 de la historia 2» (o «Vídeo…»), para el lector de pantalla. */
  phLabel(item: { kind: string; id: string }, i: number, s: number) {
    const tag = this.dupBest().has(item.id) ? ` · ${tr('ORGANIZER.THE_SHARPEST')}` : this.dupExtra().has(item.id) ? ` · ${tr('ORGANIZER.DUPLICATE')}` : '';
    return `${tr(item.kind === 'video' ? 'COMMON.VIDEO' : 'COMMON.PHOTO_2')} ${i + 1} · ${this.isPostWord()} ${s + 1}${tag}`;
  }
  private isPostWord() {
    return this.store.isPost() ? 'post' : tr('COMMON.STORY_2');
  }

  toggle(id: string) {
    const s = new Set(this.selected());
    s.has(id) ? s.delete(id) : s.add(id);
    this.selected.set(s);
  }

  moveTo(story: number) {
    const sel = this.selected();
    // Si el foco estaba en el organizador (teclado o lector de pantalla), sigue a la primera foto movida.
    const kb = !!document.activeElement?.closest('app-organizer, .p-dialog');
    this.rows.update((rows) => rows.map((r) => (sel.has(r.item.id) ? { ...r, story } : r)));
    this.selected.set(new Set());
    this.compact();
    // Con teclado, el foco sigue a la primera foto movida (si no, se perdería al rehacerse la lista).
    const first = [...sel][0];
    if (kb && first) setTimeout(() => (document.querySelector(`[data-ph="${CSS.escape(first)}"]`) as HTMLElement | null)?.focus({ preventScroll: false }), 30);
  }

  /** Reparto automático en el orden actual: de N en N. */
  distribute() {
    const n = this.per();
    this.rows.update((rows) => rows.map((r, i) => ({ ...r, story: Math.floor(i / n) })));
    this.selected.set(new Set());
  }

  /** Divide en K historias lo más iguales posible (p. ej. 10 en 3 → 4, 3 y 3). */
  split() {
    const k = this.parts();
    const n = this.rows().length;
    const base = Math.floor(n / k);
    const extra = n % k;
    let s = 0;
    let left = base + (extra > 0 ? 1 : 0);
    this.rows.update((rows) =>
      rows.map((r) => {
        if (left === 0) {
          s++;
          left = base + (s < extra ? 1 : 0);
        }
        left--;
        return { ...r, story: s };
      }),
    );
    this.selected.set(new Set());
  }

  /** Quita historias vacías renumerando las demás. */
  private compact() {
    const used = [...new Set(this.rows().map((r) => r.story))].sort((a, b) => a - b);
    const map = new Map(used.map((s, i) => [s, i]));
    this.rows.update((rows) => rows.map((r) => ({ ...r, story: map.get(r.story)! })));
  }

  /** «Listo» pulsado mientras «Aplicar» espera: se termina de repartir y luego se cierra. */
  private doneAfterAuto = false;

  apply() {
    if (this.waitingAuto()) {
      this.doneAfterAuto = true;
      return;
    }
    const groups: string[][] = this.storyIdx().map((s) => this.rows().filter((r) => r.story === s).map((r) => r.item.id));
    this.store.applyOrganization(groups);
    this.close();
  }

  close() {
    this.store.organizerOpen.set(false);
    this.store.organizerPreselect.set(null);
  }
}
