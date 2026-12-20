import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';
import { MAX_MEDIA, MediaItem } from '../../../core/models';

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
  imports: [FormsModule, Button, Dialog],
  template: `
    <p-dialog
      [header]="'Organizar ' + store.units()"
      [visible]="store.organizerOpen()"
      (visibleChange)="!$event && close()"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [focusOnShow]="false"
      [style]="{ width: 'min(640px, 100vw)', height: 'min(100dvh, 900px)', maxHeight: '100dvh' }"
      [contentStyle]="{ display: 'flex', flexDirection: 'column', gap: '12px', minHeight: '0' }"
      styleClass="organizer-dialog"
      (onShow)="load()"
    >
      <span class="muted">{{ rows().length }} archivos · {{ storyCount() }} {{ storyCount() === 1 ? store.unit() : store.units() }}</span>

      <div class="auto-box">
        <button class="auto-title" (click)="autoOpen.set(!autoOpen())" [attr.aria-expanded]="autoOpen()">
          <span>Reparto automático</span>
          <i [class]="autoOpen() ? 'bi bi-chevron-up' : 'bi bi-chevron-down'"></i>
        </button>
        @if (autoOpen()) {
        <div class="modes" role="radiogroup">
          <button role="radio" [attr.aria-checked]="mode() === 'count'" [class.on]="mode() === 'count'" (click)="mode.set('count')">
            {{ store.isPost() ? 'Cuántos posts' : 'Cuántas historias' }}
          </button>
          <button role="radio" [attr.aria-checked]="mode() === 'per'" [class.on]="mode() === 'per'" (click)="mode.set('per')">
            Fotos en cada {{ store.unit() }}
          </button>
        </div>
        <div class="step">
          <button aria-label="Menos" [disabled]="value() <= minValue()" (click)="bump(-1)"><i class="bi bi-dash"></i></button>
          <b>{{ value() }}</b>
          <button aria-label="Más" [disabled]="value() >= maxValue()" (click)="bump(1)"><i class="bi bi-plus"></i></button>
          <span class="muted">{{ mode() === 'count' ? (value() === 1 ? store.unit() : store.units()) : (value() === 1 ? 'foto en cada una' : 'fotos en cada una') }}</span>
        </div>
        <div class="preview">
          <span class="muted">Quedaría: {{ preview().join(' · ') }}</span>
          <p-button label="Aplicar" size="small" (onClick)="applyAuto()" />
        </div>
        }
      </div>

      <!-- Una sección por historia o post, con sus fotos: se ve de un vistazo qué va en cada una -->
      <div class="groups">
        @for (s of storyIdx(); track s) {
          <section class="group" [style.--c]="color(s)">
            <header>
              <span class="dot"></span>
              <b>{{ store.isPost() ? 'Post' : 'Historia' }} {{ s + 1 }}</b>
              <span class="count" [class.full]="countOf(s) > max">
                {{ countOf(s) }} {{ countOf(s) === 1 ? 'archivo' : 'archivos' }}{{ countOf(s) > max ? ' · máx. ' + max : '' }}
              </span>
            </header>
            <div class="grid">
              @for (r of rowsOf(s); track r.item.id) {
                <button class="ph" [class.sel]="selected().has(r.item.id)" (click)="toggle(r.item.id)">
                  <img [src]="r.item.thumb" alt="" loading="lazy" />
                  @if (r.item.kind === 'video') {
                    <i class="bi bi-camera-video-fill vid"></i>
                  }
                  @if (selected().has(r.item.id)) {
                    <i class="bi bi-check-circle-fill check"></i>
                  }
                </button>
              }
              @if (!countOf(s)) {
                <span class="muted empty">Vacía</span>
              }
            </div>
          </section>
        }
      </div>

      <div class="bar">
        @if (selected().size) {
          <span class="muted">{{ selected().size }} seleccionada{{ selected().size === 1 ? '' : 's' }} → mover a</span>
          <div class="targets">
            @for (s of storyIdx(); track s) {
              <button class="tgt" [style.--c]="color(s)" (click)="moveTo(s)">{{ s + 1 }}</button>
            }
            <button class="tgt new" (click)="moveTo(storyCount())"><i class="bi bi-plus-lg"></i> Nueva</button>
          </div>
        } @else {
          <span class="muted">A mano: toca las fotos y elige a qué {{ store.unit() }} van.</span>
        }
      </div>

      <ng-template #footer>
        <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="close()" />
        <p-button label="Listo" icon="bi bi-check-lg" [disabled]="overfull()" (onClick)="apply()" />
      </ng-template>
    </p-dialog>
  `,
  styles: `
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
  readonly max = MAX_MEDIA;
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
  readonly maxValue = computed(() => (this.mode() === 'count' ? Math.max(1, this.rows().length) : MAX_MEDIA));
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

  bump(d: number) {
    const v = Math.max(this.minValue(), Math.min(this.maxValue(), this.value() + d));
    if (this.mode() === 'count') this.parts.set(v);
    else this.per.set(v);
  }

  applyAuto() {
    if (this.mode() === 'count') this.split();
    else this.distribute();
  }

  readonly storyCount = computed(() => Math.max(1, ...this.rows().map((r) => r.story + 1)));
  readonly storyIdx = computed(() => Array.from({ length: this.storyCount() }, (_, i) => i));
  readonly overfull = computed(() => this.storyIdx().some((s) => this.countOf(s) > MAX_MEDIA));

  private palette = ['#f4f4f5', '#ffb703', '#06d6a0', '#4cc9f0', '#ff4d6d', '#c77dff', '#f4a261', '#90be6d', '#e9c46a', '#a0c4ff'];

  constructor() {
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
  }

  rowsOf(s: number) {
    return this.rows().filter((r) => r.story === s);
  }

  toggle(id: string) {
    const s = new Set(this.selected());
    s.has(id) ? s.delete(id) : s.add(id);
    this.selected.set(s);
  }

  moveTo(story: number) {
    const sel = this.selected();
    this.rows.update((rows) => rows.map((r) => (sel.has(r.item.id) ? { ...r, story } : r)));
    this.selected.set(new Set());
    this.compact();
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

  apply() {
    const groups: string[][] = this.storyIdx().map((s) => this.rows().filter((r) => r.story === s).map((r) => r.item.id));
    this.store.applyOrganization(groups);
    this.close();
  }

  close() {
    this.store.organizerOpen.set(false);
    this.store.organizerPreselect.set(null);
  }
}
