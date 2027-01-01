import { pct } from '../../../core/format';
import { TranslatePipe } from '@ngx-translate/core';
import { tr, errText } from '../../../core/i18n';
import { Component, ElementRef, computed, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import { ChipSelect } from '../../../shared/chip-select';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';
import { removeBackground } from '../../../core/cutout';

/**
 * Quitar el fondo: automático (personas) o tocando lo que se quiere conservar (cualquier cosa).
 * Se ve la foto; al tocar, se recorta y aparece el resultado sobre cuadros.
 */
@Component({
  selector: 'app-cutout-picker',
  imports: [TranslatePipe, Button, Dialog, ChipSelect],
  template: `
    <p-dialog
      styleClass="cutout-dlg"
      [header]="'COMMON.REMOVE_BACKGROUND' | translate"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="true"
      appendTo="body"
      [style]="{ width: 'min(520px, 94vw)' }"
    >
      @if (media(); as m) {
        <div class="top-row">
          @if (canRefine()) {
            <app-chips [label]="'CUTOUT_PICKER.TOOL' | translate" [options]="modes" [value]="mode()" (valueChange)="setMode($event)" />
          }
          <span class="spacer"></span>
          <button class="hist" (click)="undo()" [disabled]="pos() <= 0 || busy()" [attr.aria-label]="'COMMON.UNDO' | translate" [title]="'CUTOUT_PICKER.UNDO_CTRL_Z' | translate"><i class="bi bi-arrow-counterclockwise"></i></button>
          <button class="hist" (click)="redo()" [disabled]="pos() >= history().length - 1 || busy()" [attr.aria-label]="'COMMON.REDO' | translate" [title]="'CUTOUT_PICKER.REDO_CTRL_Y' | translate"><i class="bi bi-arrow-clockwise"></i></button>
        </div>
        @if (mode() !== 'cut') {
          <app-chips class="tool-chips" [label]="(mode() === 'restore' ? 'CUTOUT_PICKER.HOW_TO_RESTORE' : 'CUTOUT_PICKER.HOW_TO_ERASE') | translate" [options]="tools" [value]="tool()" (valueChange)="tool.set($event)" />
        }
        <p class="muted">
          @switch (mode()) {
            @case ('erase') {
              @if (tool() === 'ai') { {{ 'CUTOUT_PICKER.TAP_WHAT_YOU_DON_T_WANT' | translate }} } @else { {{ 'CUTOUT_PICKER.BRUSH_OVER_WHAT_YOU_DON_T' | translate }} }
            }
            @case ('restore') {
              @if (tool() === 'ai') { {{ 'CUTOUT_PICKER.TAP_WHAT_WAS_ERASED_BY_MISTAKE' | translate }} } @else { {{ 'CUTOUT_PICKER.SWIPE_OVER_WHAT_WAS_ERASED_BY' | translate }} }
            }
            @default { {{ 'CUTOUT_PICKER.DRAW_AROUND_WHAT_YOU_WANT_TO' | translate }} }
          }
        </p>
        <div
          class="frame"
          [class.busy]="busy()"
          [style.aspect-ratio]="m.width + ' / ' + m.height"
          [style.width]="'min(100%, calc(62vh * ' + m.width + ' / ' + m.height + '))'"
          tabindex="0"
          role="application"
          [attr.aria-label]="
            mode() === 'cut'
              ? tr('CUTOUT_PICKER.PHOTO_MOVE_THE_POINT_WITH_THE_3')
              : mode() === 'erase'
                ? tr('CUTOUT_PICKER.PHOTO_MOVE_THE_POINT_WITH_THE')
                : tr('CUTOUT_PICKER.PHOTO_MOVE_THE_POINT_WITH_THE_2')
          "
          (keydown)="keyPick($event)"
          (pointerdown)="down($event)"
          (pointermove)="moveP($event)"
          (pointerup)="up($event)"
          (pointercancel)="stroke.set([])"
          (pointerleave)="cursor.set(null)"
        >
          <img [src]="trial()?.img?.src ?? $any(m.el).src" alt="" [class.cut]="!!trial()" [style.visibility]="mode() === 'cut' && !edited() ? 'visible' : 'hidden'" />
          <!-- Con retoques hechos, también en «Quedarse con esto» se ve el resultado retocado. -->
          <canvas #editCv class="edit" [style.display]="mode() === 'cut' && !edited() ? 'none' : 'block'"></canvas>
          @if (cursor(); as c) {
            @if (tool() === 'brush' && mode() !== 'cut') {
            <span class="brush" [style.left.%]="c.x * 100" [style.top.%]="c.y * 100" [style.width.%]="brush() * 200" [style.aspect-ratio]="1"></span>
            }
          }
          @if (stroke().length > 1) {
            <svg class="lasso" viewBox="0 0 1 1" preserveAspectRatio="none">
              <polygon [attr.points]="strokePoints()" vector-effect="non-scaling-stroke" />
            </svg>
          }
          @if (dot(); as d) {
            <span class="dot" [style.left.%]="d.x * 100" [style.top.%]="d.y * 100"></span>
          }
          @if (busy()) {
            <span class="wait"><i class="bi bi-arrow-repeat spin"></i> {{ 'CUTOUT_PICKER.CUTTING_OUT' | translate }}</span>
          }
        </div>
        @if (mode() !== 'cut' && tool() === 'brush') {
          <div class="brush-row">
            <span>{{ 'CUTOUT_PICKER.BRUSH' | translate }}</span>
            <input type="range" [attr.aria-label]="'CUTOUT_PICKER.BRUSH_SIZE' | translate" min="0.01" max="0.12" step="0.005" [attr.aria-valuetext]="brushText()" [value]="brush()" (input)="brush.set(+$any($event.target).value)" />
          </div>
        }
        <p class="status" role="status" aria-live="polite">{{ busy() ? tr('COMMON.LOOKING') : status() }}</p>
        <div class="actions">
          @if (mode() === 'cut') {
          <p-button [label]="'CUTOUT_PICKER.PEOPLE_ONLY_AUTOMATIC' | translate" icon="bi bi-person" severity="secondary" [outlined]="true" size="small" [disabled]="busy()" (onClick)="run(null)" />
          }
          @if (trial() || edited()) {
            <p-button [label]="'CUTOUT_PICKER.AGAIN' | translate" icon="bi bi-arrow-counterclockwise" severity="secondary" [text]="true" size="small" (onClick)="reset()" />
            <p-button [label]="'COMMON.DONE' | translate" icon="bi bi-check-lg" size="small" (onClick)="confirm()" />
          }
        </div>
        <p class="muted small">{{ 'CUTOUT_PICKER.IT_RUNS_ON_YOUR_DEVICE_THE' | translate }}</p>
      }
    </p-dialog>
  `,
  styles: `
    .muted {
      color: var(--muted);
      font-size: 13px;
      margin: 0 0 10px;
      line-height: 1.5;
    }
    .small {
      font-size: 12px;
      margin-top: 10px;
    }
    /* El lienzo de Borrar/Recuperar se ve con sus proporciones, igual que la foto */
    .frame canvas.edit {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .frame:focus-visible {
      outline: 2px solid #60a5fa;
      outline-offset: 2px;
    }
    .frame {
      position: relative;
      width: 100%;
      max-height: 62vh;
      margin: 0 auto;
      border-radius: 12px;
      overflow: hidden;
      cursor: crosshair;
      background: repeating-conic-gradient(#27272a 0 25%, #18181b 0 50%) 0 0 / 16px 16px;
    }
    .frame img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
      user-select: none;
      -webkit-user-drag: none;
    }
    .frame.busy img {
      opacity: 0.55;
    }
    .frame {
      touch-action: none;
    }
    .lasso {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .lasso polygon {
      fill: rgba(255, 255, 255, 0.18);
      stroke: #fff;
      stroke-width: 2.5;
      stroke-dasharray: 6 5;
    }
    .edit {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .brush {
      position: absolute;
      transform: translate(-50%, -50%);
      border: 2px solid #fff;
      border-radius: 50%;
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5);
      pointer-events: none;
    }
    .brush-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-top: 10px;
      font-size: 13px;
      color: var(--muted);
      input {
        flex: 1;
        accent-color: #fafafa;
      }
    }
    .dot {
      position: absolute;
      width: 18px;
      height: 18px;
      margin: -9px 0 0 -9px;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.45);
      pointer-events: none;
    }
    .wait {
      position: absolute;
      left: 50%;
      bottom: 12px;
      transform: translateX(-50%);
      background: rgba(0, 0, 0, 0.7);
      color: #fff;
      font-size: 12px;
      padding: 6px 12px;
      border-radius: 999px;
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
    .top-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 10px;
    }
    .top-row .spacer {
      flex: 1;
    }
    .hist {
      border: 1px solid var(--line);
      background: transparent;
      color: var(--text);
      width: 34px;
      height: 34px;
      border-radius: 50%;
      cursor: pointer;
      display: grid;
      place-items: center;
      font-size: 15px;
    }
    .hist:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .tool-chips {
      display: block;
      margin-bottom: 10px;
    }
    .status {
      margin: 0;
      min-height: 1.3em;
      font-size: 12px;
      color: #a1a1aa;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
      margin-top: 12px;
    }
  `,
})
export class CutoutPicker {
  readonly store = inject(EditorStore);
  readonly visible = model(false);
  readonly mediaId = input<string | null>(null);
  /** 'cell': la foto de la celda; 'sticker': la foto libre elegida. */
  readonly target = input<'cell' | 'sticker' | 'top'>('sticker');
  readonly done = output<void>();

  readonly busy = signal(false);
  /** Lo que ha pasado al recortar, dicho dentro del propio diálogo. */
  readonly status = signal('');
  readonly tr = tr;
  readonly dot = signal<{ x: number; y: number } | null>(null);
  private readonly version = signal(0);
  readonly media = computed(() => {
    this.version();
    const id = this.mediaId();
    return id ? (this.store.mediaById(id) ?? null) : null;
  });
  readonly showCut = computed(() => {
    this.version();
    return !!this.media()?.cutoutEl && this.done_();
  });
  private readonly done_ = signal(false);

  /** Trazo del dedo: si es corto es un toque; si es largo, rodea lo que se quiere conservar. */
  readonly stroke = signal<{ x: number; y: number }[]>([]);
  readonly strokePoints = computed(() => this.stroke().map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(' '));
  private rect: DOMRect | null = null;
  private startPx = { x: 0, y: 0 };
  private moved = 0;

  private norm(e: PointerEvent) {
    let r = { left: this.rect!.left, top: this.rect!.top, width: this.rect!.width, height: this.rect!.height };
    // La foto (o el lienzo de Borrar/Recuperar) se ve entera dentro del marco, sin estirar:
    // se cuenta sobre lo que se ve, aunque el marco no tenga justo sus proporciones.
    const cv = this.editCv()?.nativeElement;
    const src = this.mode() !== 'cut' && cv?.width && cv.height ? { w: cv.width, h: cv.height } : { w: this.media()?.width ?? 0, h: this.media()?.height ?? 0 };
    if (src.w && src.h) {
      const k = Math.min(r.width / src.w, r.height / src.h);
      const w = src.w * k;
      const h = src.h * k;
      r = { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
    }
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  }

  /** Con teclado: las flechas mueven el punto (Mayús, más rápido) e Intro recorta lo que hay debajo. */
  keyPick(e: KeyboardEvent) {
    if (this.busy()) return;
    const step = e.shiftKey ? 0.1 : 0.025;
    const d = this.dot() ?? { x: 0.5, y: 0.5 };
    const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (mv[e.key]) {
      e.preventDefault();
      const [dx, dy] = mv[e.key];
      this.dot.set({ x: Math.min(1, Math.max(0, d.x + dx)), y: Math.min(1, Math.max(0, d.y + dy)) });
      this.status.set(tr('CUTOUT_PICKER.POINT_AT', { p1: String(Math.round(this.dot()!.x * 100)), p2: String(Math.round(this.dot()!.y * 100)) }));
      // En Borrar/Recuperar el aro del pincel sigue al punto.
      if (this.mode() !== 'cut') this.cursor.set(this.toFrame(this.dot()!));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this.mode() === 'cut') this.run(d);
      else if (this.tool() === 'ai') this.aiEdit(d);
      else {
        this.paint(d, d);
        this.edited.set(true);
        this.push();
      }
    }
  }

  /** De un punto de la foto (0..1) a su sitio en el marco (que puede tener bandas a los lados). */
  private toFrame(p: { x: number; y: number }) {
    const fr = document.querySelector('.cutout-dlg .frame') as HTMLElement | null;
    const cv = this.editCv()?.nativeElement;
    if (!fr || !cv?.width) return p;
    const W = fr.clientWidth;
    const H = fr.clientHeight;
    const k = Math.min(W / cv.width, H / cv.height);
    const w = cv.width * k;
    const h = cv.height * k;
    return { x: ((W - w) / 2 + p.x * w) / W, y: ((H - h) / 2 + p.y * h) / H };
  }

  down(e: PointerEvent) {
    if (this.busy()) return;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    this.rect = el.getBoundingClientRect();
    if (this.mode() !== 'cut' && this.tool() === 'ai') {
      this.aiAt = this.norm(e);
      return;
    }
    if (this.mode() !== 'cut') {
      this.painting = true;
      this.lastPaint = this.norm(e);
      this.paint(this.lastPaint, this.lastPaint);
      return;
    }
    this.startPx = { x: e.clientX, y: e.clientY };
    this.moved = 0;
    this.dot.set(null);
    this.trial.set(null);
    this.edited.set(false);
    this.stroke.set([this.norm(e)]);
  }

  moveP(e: PointerEvent) {
    if (this.mode() !== 'cut') {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      // El aro se dibuja sobre el marco; el pincel, sobre la foto tal como se ve dentro de él.
      this.cursor.set({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
      if (this.painting && this.lastPaint) {
        this.rect = r;
        const p = this.norm(e);
        this.paint(this.lastPaint, p);
        this.lastPaint = p;
      }
      return;
    }
    if (!this.rect || !this.stroke().length) return;
    this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.startPx.x, e.clientY - this.startPx.y));
    const p = this.norm(e);
    const last = this.stroke().at(-1)!;
    if (Math.hypot(p.x - last.x, p.y - last.y) > 0.006) this.stroke.update((l) => [...l, p]);
  }

  up(e: PointerEvent) {
    if (this.mode() !== 'cut' && this.tool() === 'ai') {
      const p = this.aiAt;
      this.aiAt = null;
      this.rect = null;
      if (p) this.aiEdit(p);
      return;
    }
    if (this.mode() !== 'cut') {
      if (this.painting) this.push();
      this.painting = false;
      this.lastPaint = null;
      this.rect = null;
      return;
    }
    if (!this.rect || !this.stroke().length) return;
    const pts = this.stroke();
    if (this.moved < 12 || pts.length < 4) {
      this.stroke.set([]);
      this.run(this.norm(e));
    } else {
      this.run(null, pts);
    }
    this.rect = null;
  }

  // ---- Retocar el recorte: borrar lo que sobra o recuperar lo borrado de más ----
  readonly modes = [
    { get label() { return tr('CUTOUT_PICKER.KEEP_THIS'); }, value: 'cut', icon: 'bi-scissors' },
    { get label() { return tr('COMMON.DELETE'); }, value: 'erase', icon: 'bi-eraser' },
    { get label() { return tr('CUTOUT_PICKER.RESTORE'); }, value: 'restore', icon: 'bi-brush' },
  ];
  readonly mode = signal<'cut' | 'erase' | 'restore'>('cut');
  readonly brush = signal(0.035);
  readonly cursor = signal<{ x: number; y: number } | null>(null);
  readonly edited = signal(false);
  readonly editCv = viewChild<ElementRef<HTMLCanvasElement>>('editCv');
  private painting = false;
  private lastPaint: { x: number; y: number } | null = null;
  private original: HTMLCanvasElement | null = null;

  /** Hay un recorte (probado o ya hecho) que se puede retocar. */
  readonly canRefine = computed(() => {
    this.version();
    return !!(this.trial() || this.media()?.cutoutEl);
  });

  // ---- Retocar con IA: tocar un objeto y se borra (o se recupera) entero ----
  readonly tools = [
    { get label() { return tr('CUTOUT_PICKER.WITH_AI'); }, value: 'ai', icon: 'bi-magic' },
    { get label() { return tr('CUTOUT_PICKER.BRUSH'); }, value: 'brush', icon: 'bi-brush' },
  ];
  readonly tool = signal<'ai' | 'brush'>('ai');
  private aiAt: { x: number; y: number } | null = null;

  private async aiEdit(p: { x: number; y: number }) {
    const m = this.media();
    const cv = this.editCv()?.nativeElement;
    if (!m || !cv || !cv.width) return;
    this.dot.set(p);
    this.busy.set(true);
    try {
      // El objeto tocado, recortado de la foto original: su transparencia es la máscara.
      const file = await removeBackground(m.file, p, m.el as HTMLImageElement);
      const obj = new Image();
      obj.src = URL.createObjectURL(file);
      await obj.decode();
      const ctx = cv.getContext('2d')!;
      if (this.mode() === 'erase') {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        // Con su borde: la máscara se ensancha un poco (y se pasa dos veces) para que no quede
        // un contorno finito de lo borrado.
        const d = Math.max(2, Math.round(Math.max(cv.width, cv.height) / 300));
        for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]])
          for (let k = 0; k < 2; k++) ctx.drawImage(obj, dx, dy, cv.width, cv.height);
        ctx.restore();
      } else {
        ctx.drawImage(obj, 0, 0, cv.width, cv.height);
      }
      URL.revokeObjectURL(obj.src);
      this.edited.set(true);
      this.push();
    } catch (e) {
      this.store.notify(errText(e));
    } finally {
      this.busy.set(false);
      this.dot.set(null);
    }
  }

  // ---- Deshacer y rehacer, solo de esta foto ----
  readonly history = signal<{ trial: CutTrial | null; canvas: HTMLCanvasElement | null; mode?: 'cut' | 'erase' | 'restore' }[]>([{ trial: null, canvas: null }]);
  readonly pos = signal(0);

  private push() {
    const cv = this.editCv()?.nativeElement;
    let copy: HTMLCanvasElement | null = null;
    if (this.edited() && cv && cv.width) {
      copy = document.createElement('canvas');
      copy.width = cv.width;
      copy.height = cv.height;
      copy.getContext('2d')!.drawImage(cv, 0, 0);
    }
    const h = this.history().slice(0, this.pos() + 1);
    h.push({ trial: this.trial(), canvas: copy, mode: this.mode() });
    this.history.set(h.slice(-30));
    this.pos.set(this.history().length - 1);
  }

  private go(i: number) {
    const st = this.history()[i];
    if (!st) return;
    this.pos.set(i);
    this.trial.set(st.trial);
    this.stroke.set([]);
    // El mensaje habla del paso al que se ha vuelto (si ya no hay recorte, no dice «Recortado»).
    this.status.set(st.trial ? tr('CUTOUT_PICKER.CUT_OUT_PRESS_DONE_TO_USE') : '');
    // El foco no se pierde: vuelve a la foto (con teclado se sigue desde ahí).
    // (Con un poco de espera: al deshacer el primer recorte, la foto se vuelve a pintar y el botón se apaga.)
    const refocus = () => {
      const a = document.activeElement as HTMLElement | null;
      if (a && a !== document.body && !(a as HTMLButtonElement).disabled && a.closest('.cutout-dlg')) return;
      (document.querySelector('.cutout-dlg .frame') as HTMLElement | null)?.focus();
    };
    setTimeout(refocus, 0);
    setTimeout(refocus, 120);
    const cv = this.editCv()?.nativeElement;
    if (st.canvas && cv) {
      cv.width = st.canvas.width;
      cv.height = st.canvas.height;
      cv.getContext('2d')!.drawImage(st.canvas, 0, 0);
      this.edited.set(true);
      // Se sigue con la herramienta elegida (Borrar o Recuperar): deshacer no la cambia.
      // Solo si se estaba en «Quedarse con esto» se pasa a la del paso.
      if (this.mode() === 'cut') this.mode.set(st.mode && st.mode !== 'cut' ? st.mode : 'erase');
    } else {
      this.edited.set(false);
      // De vuelta a la foto sin recortar: fuera la marca del toque.
      if (!st.trial) this.dot.set(null);
      // Se sigue con la misma herramienta (Borrar o Recuperar), sobre el recorte de ese paso
      // (o sobre el recorte que ya tenía la foto al abrir).
      if (this.mode() !== 'cut') {
        if (st.trial || this.media()?.cutoutEl) this.startEdit();
        else {
          this.mode.set('cut');
          // Sin pincel: no queda su anillo pintado encima de la foto (ni la marca del toque).
          this.cursor.set(null);
          this.dot.set(null);
        }
      }
    }
  }

  undo() {
    if (this.pos() > 0 && !this.busy()) this.go(this.pos() - 1);
  }
  redo() {
    if (this.pos() < this.history().length - 1 && !this.busy()) this.go(this.pos() + 1);
  }

  /** Mientras está abierta, Ctrl+Z deshace aquí y no en el collage. */
  private localKeys = effect(() => {
    this.store.localUndo = this.visible() ? { undo: () => this.undo(), redo: () => this.redo() } : null;
  });

  setMode(m: 'cut' | 'erase' | 'restore') {
    // El contorno del lazo es solo para elegir qué recortar: al retocar ya no se enseña.
    if (m !== 'cut') this.stroke.set([]);
    if (m !== 'cut' && this.mode() === 'cut' && !this.edited()) this.startEdit();
    this.mode.set(m);
  }

  /** Lienzo de trabajo con el recorte actual a tamaño real, y la foto original para recuperar. */
  private startEdit() {
    const m = this.media();
    const cv = this.editCv()?.nativeElement;
    const src = (this.trial()?.img ?? m?.cutoutEl) as HTMLImageElement | undefined;
    if (!m || !cv || !src) return;
    cv.width = src.naturalWidth;
    cv.height = src.naturalHeight;
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(src, 0, 0);
    this.original = document.createElement('canvas');
    this.original.width = cv.width;
    this.original.height = cv.height;
    this.original.getContext('2d')!.drawImage(m.el as HTMLImageElement, 0, 0, cv.width, cv.height);
  }

  private paint(a: { x: number; y: number }, b: { x: number; y: number }) {
    const cv = this.editCv()?.nativeElement;
    if (!cv || !cv.width) return;
    const ctx = cv.getContext('2d')!;
    const r = this.brush() * cv.width;
    const line = (c: CanvasRenderingContext2D) => {
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.lineWidth = r * 2;
      c.beginPath();
      c.moveTo(a.x * cv.width, a.y * cv.height);
      c.lineTo(b.x * cv.width, b.y * cv.height + 0.01);
      c.stroke();
    };
    if (this.mode() === 'erase') {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      line(ctx);
      ctx.restore();
    } else if (this.original) {
      // Recuperar: la opacidad de cada punto sube lo que pasa el pincel (sumada, sin pasar de 1) y
      // el color es el de la foto original. Pintarla encima dejaba un aro tenue en el borde del pincel.
      const tmp = document.createElement('canvas');
      tmp.width = cv.width;
      tmp.height = cv.height;
      const t = tmp.getContext('2d')!;
      t.drawImage(cv, 0, 0);
      t.globalCompositeOperation = 'lighter';
      line(t);
      t.globalCompositeOperation = 'source-in';
      t.drawImage(this.original, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
    }
    this.edited.set(true);
  }

  /** Lo retocado pasa a ser el recorte de prueba (y «Listo» lo guarda). */
  private async bakeEdit() {
    const cv = this.editCv()?.nativeElement;
    if (!cv) return;
    const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
    const m = this.media()!;
    const file = new File([blob], (m.file.name || 'foto').replace(/\.[^.]+$/, '') + '-recorte.png', { type: 'image/png' });
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode();
    this.trial.set({ file, img, point: m.cutPoint ?? null });
  }

  /** Resultado de prueba: no se aplica hasta pulsar «Listo». */
  readonly trial = signal<{ file: File; img: HTMLImageElement; point: { x: number; y: number } | null } | null>(null);

  /** El tamaño del pincel para el lector de pantalla: en % de 1 a 100 (no «0.035»). */
  brushText() {
    return pct(((this.brush() - 0.01) / 0.11) * 99 + 1);
  }

  async run(point: { x: number; y: number } | null, lasso: { x: number; y: number }[] | null = null) {
    const id = this.mediaId();
    if (!id) return;
    this.dot.set(point);
    if (!lasso) this.stroke.set([]);
    this.busy.set(true);
    const r = await this.store.previewCutout(id, point, lasso);
    this.busy.set(false);
    if (r) {
      // Si el recorte sale casi vacío, se dice (en vez de dejar la foto como estaba sin explicación).
      const cover = coverage(r.img);
      // Casi vacío, o casi entera (no ha distinguido nada): se dice en vez de dejarlo igual sin explicación.
      if (cover < (!point && !lasso ? 0.03 : 0.005) || (!point && !lasso && cover > 0.97)) {
        const key = !point && !lasso ? 'CUTOUT_PICKER.NO_PERSON_FOUND_TAP_WHAT_YOU' : 'CUTOUT_PICKER.COULDN_T_CUT_OUT_THERE_TRY';
        this.status.set(tr(key));
        // Vivo: si se cambia de idioma con el aviso abierto, cambia con él.
        this.store.notify(() => tr(key));
        return;
      }
      this.status.set(tr('CUTOUT_PICKER.CUT_OUT_PRESS_DONE_TO_USE'));
      this.trial.set(r);
      this.edited.set(false);
      this.push();
    } else {
      // Ha fallado: no queda nada recortado que usar.
      this.status.set('');
    }
  }

  async confirm() {
    const id = this.mediaId();
    if (this.edited()) await this.bakeEdit();
    const t = this.trial();
    if (!id || !t) return;
    await this.store.applyCutout(id, t, this.target());
    this.done.emit();
    this.visible.set(false);
    this.reset();
  }

  /** Al abrir de nuevo, se empieza mostrando la foto original. */
  reset() {
    this.status.set('');
    this.cursor.set(null);
    this.done_.set(false);
    this.dot.set(null);
    this.stroke.set([]);
    this.trial.set(null);
    this.mode.set('cut');
    this.edited.set(false);
    this.history.set([{ trial: null, canvas: null }]);
    this.pos.set(0);
  }
}

type CutTrial = { file: File; img: HTMLImageElement; point: { x: number; y: number } | null };

/** ¿El recorte apenas tiene nada (menos del 0,5 % de la imagen)? */
/** Parte de la imagen que queda visible tras recortar (0–1). */
function coverage(img: HTMLImageElement): number {
  try {
    const W = 96;
    const H = Math.max(1, Math.round((W * img.naturalHeight) / Math.max(1, img.naturalWidth)));
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (!x) return 0.5;
    x.drawImage(img, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data;
    let on = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 40) on++;
    return on / (W * H);
  } catch {
    return 0.5;
  }
}
