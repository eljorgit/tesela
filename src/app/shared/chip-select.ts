import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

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
    <div class="chips" role="radiogroup">
      @for (o of options(); track $index) {
        <button
          type="button"
          class="chip"
          role="radio"
          [attr.aria-checked]="o.value === value()"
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
  readonly options = input.required<readonly ChipOption[]>();
  readonly value = input<unknown>();
  readonly disabled = input(false);
  readonly valueChange = output<any>();
}
