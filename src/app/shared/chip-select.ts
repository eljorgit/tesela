import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface ChipOption {
  label: string;
  value: unknown;
  icon?: string;
}

/** Elegir una opción entre varias: chips en fila; la elegida va en blanco. */
@Component({
  selector: 'app-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="chips" role="radiogroup" [attr.aria-labelledby]="labelledBy() || null" [attr.aria-label]="labelledBy() ? null : label() || null" (keydown)="onKey($event)">
      @for (o of options(); track $index; let i = $index) {
        <button
          type="button"
          class="chip"
          role="radio"
          [attr.aria-checked]="o.value === value()"
          [attr.tabindex]="o.value === value() || (i === 0 && !hasValue()) ? 0 : -1"
          [class.active]="o.value === value()"
          [disabled]="disabled()"
          (click)="o.value !== value() && valueChange.emit(o.value)"
        >
          @if (o.icon) {
            <i [class]="'bi ' + o.icon"></i>
          }
          {{ o.label }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chip {
      font: inherit;
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      padding: 6px 10px;
      border-radius: 999px;
      border: 1px solid var(--line, #27272a);
      background: transparent;
      color: var(--text, #fafafa);
      cursor: pointer;
      transition: background 0.12s, color 0.12s;
    }
    .chip.active {
      background: var(--text, #fafafa);
      color: var(--bg, #09090b);
      border-color: var(--text, #fafafa);
    }
    .chip:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .chip i {
      margin-right: 4px;
    }
  `,
})
export class ChipSelect {
  readonly hasValue = computed(() => this.options().some((o) => o.value === this.value()));

  /** Como un grupo de opciones: las flechas cambian de opción (y la eligen). */
  onKey(e: KeyboardEvent) {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'Home' ? -99 : e.key === 'End' ? 99 : 0;
    if (!d || this.disabled()) return;
    e.preventDefault();
    const opts = this.options();
    const cur = Math.max(0, opts.findIndex((o) => o.value === this.value()));
    const next = d === -99 ? 0 : d === 99 ? opts.length - 1 : (cur + d + opts.length) % opts.length;
    this.valueChange.emit(opts[next].value);
    const btns = (e.currentTarget as HTMLElement).querySelectorAll('button');
    requestAnimationFrame(() => (btns[next] as HTMLElement | undefined)?.focus());
  }

  readonly options = input.required<readonly ChipOption[]>();
  readonly value = input<unknown>();
  readonly disabled = input(false);
  /** Id de la etiqueta que nombra el grupo. */
  readonly labelledBy = input('');
  /** Nombre del grupo para el lector de pantalla. */
  readonly label = input('');
  readonly valueChange = output<any>();
}
