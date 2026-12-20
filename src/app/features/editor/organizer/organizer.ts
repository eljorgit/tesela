import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { Select } from 'primeng/select';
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
  imports: [FormsModule, Button, Dialog, Select],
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
      <div class="top">
        <span class="muted">{{ rows().length }} archivos · {{ storyCount() }} {{ storyCount() === 1 ? store.unit() : store.units() }}</span>
        <span class="auto">
          Repartir de
          <p-select [options]="perOptions" [ngModel]="per()" (ngModelChange)="per.set($event)" size="small" appendTo="body" />
          en
          <p-button label="Repartir" size="small" severity="secondary" [outlined]="true" (onClick)="distribute()" />
        </span>
        <span class="auto">
          o en
          <p-select [options]="countOptions()" [ngModel]="parts()" (ngModelChange)="parts.set($event)" size="small" appendTo="body" />
          {{ store.units() }}
          <p-button label="Dividir" size="small" severity="secondary" [outlined]="true" (onClick)="split()" />
        </span>
      </div>

      <div class="stories">
        @for (s of storyIdx(); track s) {
          <span class="pill" [class.full]="countOf(s) > max" [style.--c]="color(s)">
            {{ store.isPost() ? 'Post' : 'Historia' }} {{ s + 1 }} · {{ countOf(s) }}{{ countOf(s) > max ? ' (máx. ' + max + ')' : '' }}
          </span>
        }
      </div>

      <div class="grid">
        @for (r of rows(); track r.item.id; let i = $index) {
          <button class="ph" [class.sel]="selected().has(r.item.id)" (click)="toggle(r.item.id)" [style.--c]="color(r.story)">
            <img [src]="r.item.thumb" alt="" />
            @if (r.item.kind === 'video') {
              <i class="bi bi-camera-video-fill vid"></i>
            }
            <span class="badge">{{ r.story + 1 }}</span>
            @if (selected().has(r.item.id)) {
              <i class="bi bi-check-circle-fill check"></i>
            }
          </button>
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
          <span class="muted">Toca las fotos para seleccionarlas y elige a qué {{ store.unit() }} van.</span>
        }
      </div>

      <ng-template #footer>
        <p-button label="Cancelar" severity="secondary" [text]="true" (onClick)="close()" />
        <p-button label="Listo" icon="bi bi-check-lg" [disabled]="overfull()" (onClick)="apply()" />
      </ng-template>
    </p-dialog>
  `,
  styles: `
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
    .stories {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .pill {
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--c);
      color: var(--text);
      &.full {
        background: rgba(220, 38, 38, 0.3);
      }
    }
    .grid {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
      gap: 8px;
      align-content: start;
    }
    .ph {
      position: relative;
      aspect-ratio: 1;
      padding: 0;
      border: 3px solid var(--c);
      border-radius: 12px;
      overflow: hidden;
      background: #000;
      cursor: pointer;
      img {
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
  readonly parts = signal(2);
  readonly countOptions = computed(() =>
    Array.from({ length: Math.max(1, Math.min(10, this.rows().length) - 1) }, (_, i) => ({ label: `${i + 2}`, value: i + 2 })),
  );
  readonly perOptions = Array.from({ length: MAX_MEDIA }, (_, i) => ({ label: `${i + 1}`, value: i + 1 }));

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
    const pre = this.store.organizerPreselect();
    this.selected.set(pre ? new Set([pre]) : new Set());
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
