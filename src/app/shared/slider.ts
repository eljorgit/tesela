import { Component, ElementRef, afterNextRender, computed, forwardRef, inject, input, signal } from '@angular/core';
import { tr } from '../core/i18n';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Deslizador pensado para el móvil dentro de un panel con scroll:
 *  - Con el dedo, solo cambia si arrastras en horizontal. Si el gesto empieza en vertical,
 *    se deja hacer scroll y el valor no se toca. Tocar sin arrastrar no cambia nada.
 *  - El valor se mueve con el desplazamiento del dedo (no salta a donde tocas).
 *  - Con ratón, como siempre: clic en la barra para ir a un punto y arrastrar.
 * Se usa con [(ngModel)] o [ngModel] + (ngModelChange). Con [range]="true" el valor es [a, b].
 */
@Component({
  selector: 'app-slider',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => AppSlider), multi: true }],
  host: {
    class: 'app-slider',
    '[class.disabled]': 'disabled()',
    '(pointerdown)': 'onDown($event)',
    '(pointermove)': 'onMove($event)',
    '(pointerup)': 'onUp($event)',
    '(pointercancel)': 'onCancel($event)',
  },
  template: `
    <div class="track">
      <div class="fill" [style.left.%]="fill().l" [style.width.%]="fill().w"></div>
    </div>
    @for (p of thumbs(); track $index) {
      <span
        class="thumb"
        [class.active]="active() === $index"
        [style.left.%]="p"
        role="slider"
        tabindex="0"
        [attr.aria-valuemin]="round(min())"
        [attr.aria-valuemax]="round(max())"
        [attr.aria-valuenow]="round(values()[$index])"
        [attr.aria-valuetext]="valueText() ? valueText()!(values()[$index]) : '' + round(values()[$index])"
        [attr.aria-label]="name() + (thumbs().length > 1 ? ($index ? ' (' + endWord() + ')' : ' (' + startWord() + ')') : '')"
        (keydown)="onKey($event, $index)"
        (focus)="active.set($index)"
        (blur)="active() === $index && active.set(-1)"
      ></span>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      flex: 1;
      height: 28px;
      touch-action: pan-y;
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
    }
    :host(.disabled) {
      opacity: 0.4;
      pointer-events: none;
    }
    .track {
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      height: 4px;
      margin-top: -2px;
      border-radius: 2px;
      background: #3f3f46;
    }
    .fill {
      position: absolute;
      top: 0;
      bottom: 0;
      border-radius: 2px;
      background: var(--text, #f4f4f5);
    }
    .thumb {
      position: absolute;
      top: 50%;
      width: 18px;
      height: 18px;
      margin: -9px 0 0 -9px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35), 0 1px 4px rgba(0, 0, 0, 0.45);
      transition: transform 0.12s ease;
      outline: none;
    }
    .thumb.active,
    .thumb:focus-visible {
      transform: scale(1.18);
    }
    .thumb:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: 2px;
    }
  `,
})
export class AppSlider implements ControlValueAccessor {
  /** Nombre para el lector de pantalla. Si no se da, se toma el texto de la fila («Zoom», «Giro»…). */
  readonly label = input<string>('');
  /** Cómo se lee el valor (p. ej. «28 %» cuando el número interno es otro). */
  readonly valueText = input<((v: number) => string) | null>(null);
  private readonly rowLabel = signal('');
  readonly name = computed(() => (this.label() ? tr(this.label()) : '') || this.rowLabel() || tr('SLIDER.VALUE'));
  readonly startWord = () => tr('SLIDER.START');
  readonly endWord = () => tr('SLIDER.END');
  /** Sin decimales de más (9.155999 → 9.16). */
  round(v: number) {
    // Sin restos de coma flotante («0.05000000074505806» → 0.05).
    return Math.round((v ?? 0) * 100) / 100;
  }
  private readonly findRowLabel = afterNextRender(() => {
    const el = this.host.nativeElement as HTMLElement;
    const row = el.closest('.slider-row, .row, label, .field');
    const span = row?.querySelector(':scope > span, :scope > label, :scope > .lbl');
    const t = (el.getAttribute('aria-label') || span?.textContent || '').replace(/\s+/g, ' ').trim();
    if (t) this.rowLabel.set(tr(t));
  });
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly range = input(false);

  private host = inject(ElementRef<HTMLElement>);
  readonly values = signal<number[]>([0]);
  readonly disabled = signal(false);
  readonly active = signal(-1);

  constructor() {
    // Estilo Photoshop: con el ratón, arrastrar la etiqueta de al lado (p. ej. «Tamaño») cambia el valor.
    afterNextRender(() => this.attachScrub());
  }

  private attachScrub() {
    if (this.range()) return;
    const label = (this.host.nativeElement as HTMLElement).previousElementSibling as HTMLElement | null;
    if (!label || label.tagName !== 'SPAN') return;
    label.style.cursor = 'ew-resize';
    label.style.userSelect = 'none';
    label.title = label.title || '↔';
    label.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.pointerType === 'touch' || this.disabled()) return;
      e.preventDefault();
      label.setPointerCapture(e.pointerId);
      const x0 = e.clientX;
      const v0 = this.values()[0];
      // 250 px de arrastre recorren todo el rango (con Mayús, más fino).
      const span = this.max() - this.min();
      const move = (ev: PointerEvent) => this.emit(0, v0 + ((ev.clientX - x0) / (ev.shiftKey ? 1000 : 250)) * span);
      const up = () => {
        label.removeEventListener('pointermove', move);
        label.removeEventListener('pointerup', up);
        label.removeEventListener('pointercancel', up);
        this.onTouched();
      };
      label.addEventListener('pointermove', move);
      label.addEventListener('pointerup', up);
      label.addEventListener('pointercancel', up);
    });
  }

  private onChange: (v: number | number[]) => void = () => {};
  private onTouched: () => void = () => {};

  private pct(v: number) {
    const span = this.max() - this.min() || 1;
    return Math.max(0, Math.min(100, ((v - this.min()) / span) * 100));
  }

  readonly thumbs = computed(() => this.values().map((v) => this.pct(v)));
  readonly fill = computed(() => {
    const t = this.thumbs();
    if (this.range() && t.length > 1) return { l: Math.min(t[0], t[1]), w: Math.abs(t[1] - t[0]) };
    // Sin rango, la barra se rellena desde el cero si está dentro (p. ej. de -100 a 100).
    const zero = this.min() < 0 && this.max() > 0 ? this.pct(0) : 0;
    return { l: Math.min(zero, t[0]), w: Math.abs(t[0] - zero) };
  });

  writeValue(v: number | number[] | null): void {
    if (Array.isArray(v)) this.values.set([Number(v[0]) || 0, Number(v[1]) || 0]);
    else this.values.set([Number(v ?? 0) || 0]);
  }
  registerOnChange(fn: (v: number | number[]) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(d: boolean): void {
    this.disabled.set(d);
  }

  private snap(v: number) {
    const st = this.step() || 1;
    const s = Math.round((v - this.min()) / st) * st + this.min();
    const dec = (String(st).split('.')[1] ?? '').length;
    return Math.max(this.min(), Math.min(this.max(), Number(s.toFixed(dec))));
  }

  private emit(i: number, v: number) {
    const vals = [...this.values()];
    let nv = this.snap(v);
    if (this.range() && vals.length > 1) {
      // Los dos extremos no se cruzan.
      nv = i === 0 ? Math.min(nv, vals[1]) : Math.max(nv, vals[0]);
    }
    if (vals[i] === nv) return;
    vals[i] = nv;
    this.values.set(vals);
    this.onChange(this.range() ? [vals[0], vals[1]] : vals[0]);
  }

  // --- Gestos ---------------------------------------------------------------

  private g: { id: number; x0: number; y0: number; v0: number; thumb: number; touch: boolean; dragging: boolean } | null = null;

  private valueAt(clientX: number) {
    const r = this.host.nativeElement.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / (r.width || 1)));
    return this.min() + f * (this.max() - this.min());
  }

  private nearest(clientX: number) {
    if (!this.range() || this.values().length < 2) return 0;
    const v = this.valueAt(clientX);
    const [a, b] = this.values();
    return Math.abs(v - a) <= Math.abs(v - b) ? 0 : 1;
  }

  onDown(e: PointerEvent) {
    if (this.disabled() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const thumb = this.nearest(e.clientX);
    // Al pulsar en la barra, el foco pasa a ese tirador (y luego funcionan las flechas).
    const th = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="slider"]')[thumb];
    if (th && document.activeElement !== th) setTimeout(() => th.focus({ preventScroll: true }));
    const touch = e.pointerType !== 'mouse';
    this.g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, v0: this.values()[thumb], thumb, touch, dragging: !touch };
    if (!touch) {
      // Ratón: va directo al punto y se arrastra desde ahí.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      this.active.set(thumb);
      this.emit(thumb, this.valueAt(e.clientX));
      e.preventDefault();
    }
  }

  onMove(e: PointerEvent) {
    const g = this.g;
    if (!g || g.id !== e.pointerId) return;
    if (!g.dragging) {
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      // Hasta que no quede claro que es horizontal, no se toca el valor.
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        this.g = null; // es scroll
        return;
      }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      g.dragging = true;
      g.x0 = e.clientX; // sin salto al empezar
      this.active.set(g.thumb);
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* nada */
      }
    }
    if (g.touch) {
      const w = this.host.nativeElement.getBoundingClientRect().width || 1;
      this.emit(g.thumb, g.v0 + ((e.clientX - g.x0) / w) * (this.max() - this.min()));
    } else {
      this.emit(g.thumb, this.valueAt(e.clientX));
    }
  }

  onUp(e: PointerEvent) {
    if (this.g?.id === e.pointerId && this.g.dragging) this.onTouched();
    this.g = null;
    this.active.set(-1);
  }

  onCancel(e: PointerEvent) {
    this.onUp(e);
  }

  onKey(e: KeyboardEvent, i: number) {
    const st = this.step() || 1;
    const big = (this.max() - this.min()) / 10;
    const v = this.values()[i];
    const map: Record<string, number> = {
      ArrowRight: v + st,
      ArrowUp: v + st,
      ArrowLeft: v - st,
      ArrowDown: v - st,
      PageUp: v + big,
      PageDown: v - big,
      Home: this.min(),
      End: this.max(),
    };
    if (e.key in map) {
      e.preventDefault();
      this.emit(i, map[e.key]);
    }
  }
}
