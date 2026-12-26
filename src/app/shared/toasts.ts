import { TranslatePipe } from '@ngx-translate/core';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { EditorStore, NoticeAction } from '../core/editor-store';

interface Toast {
  id: number;
  text: () => string;
  action?: NoticeAction;
}

/** Avisos discretos. Los que llevan botón (p. ej. "Recargar ahora") se quedan hasta que los cierras. */
@Component({
  selector: 'app-toasts',
  imports: [TranslatePipe],
  // Con un diálogo abierto, los avisos van arriba para no tapar sus botones.
  host: { '[class.top]': 'top()' },
  template: `
    @for (t of shown(); track t.id) {
      <div class="toast" [class.sticky]="!!t.action" (click)="!t.action && dismiss(t.id)">
        <span class="text">{{ t.text() }}</span>
        @if (t.action; as a) {
          <button class="act" (click)="$event.stopPropagation(); a.run(); dismiss(t.id)">
            @if (a.icon) {
              <i [class]="a.icon"></i>
            }
            {{ a.label }}
          </button>
          <button class="close" (click)="$event.stopPropagation(); dismiss(t.id)" [attr.aria-label]="'COMMON.CLOSE' | translate">
            <i class="bi bi-x-lg"></i>
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      left: 50%;
      bottom: calc(24px + env(safe-area-inset-bottom));
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      gap: 8px;
      z-index: 2000;
      width: min(440px, 92vw);
      pointer-events: none;
    }
    .toast {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      background: #f4f4f5;
      color: #0b0b0d;
      font-size: 13px;
      padding: 10px 14px;
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
      animation: in 0.2s ease-out;
    }
    .toast.sticky {
      padding: 8px 8px 8px 14px;
    }
    .text {
      flex: 1;
      line-height: 1.4;
    }
    .act {
      font: inherit;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 9px;
      border: none;
      background: #0b0b0d;
      color: #f4f4f5;
      cursor: pointer;
      white-space: nowrap;
    }
    :host(.top) {
      bottom: auto;
      top: calc(16px + env(safe-area-inset-top));
    }
    .close {
      border: none;
      background: none;
      color: #52525b;
      min-width: 32px;
      min-height: 32px;
      display: inline-grid;
      place-items: center;
      border-radius: 8px;
      padding: 6px;
      cursor: pointer;
      font-size: 13px;
    }
    @keyframes in {
      from {
        opacity: 0;
        transform: translateY(8px);
      }
    }
  `,
})
export class Toasts {
  private store = inject(EditorStore);
  readonly visible = signal<Toast[]>([]);
  readonly top = signal(false);
  /** Con un diálogo abierto, los avisos con «Deshacer» esperan a que se cierre (no tapan su título ni sus botones). */
  readonly dialogOpen = signal(false);
  readonly shown = computed(() => (this.dialogOpen() ? this.visible().filter((t) => !t.action?.undo) : this.visible()));
  private seen = 0;
  private n = 0;

  constructor() {
    effect(() => {
      const msgs = this.store.messages();
      const fresh = msgs.slice(this.seen);
      this.seen = msgs.length;
      if (fresh.length) this.top.set(!!document.querySelector('.p-dialog-mask, [role="dialog"][aria-modal="true"]'));
      for (const m of fresh) {
        const id = ++this.n;
        const text = m.text;
        this.visible.update((v) => [...v, { id, text: typeof text === 'function' ? text : () => text, action: m.action }]);
        if (!m.action) setTimeout(() => this.dismiss(id), 4500);
      }
    });
  }

  /** Los avisos con «Deshacer» se van cuando ya no hay nada que deshacer. */
  private readonly sweep = setInterval(() => {
    const v = this.visible();
    // Si se abre un diálogo con avisos a la vista, los avisos suben para no tapar sus botones.
    if (v.length) {
      const open = !!document.querySelector('.p-dialog-mask, [role="dialog"][aria-modal="true"]');
      this.top.set(open);
      this.dialogOpen.set(open);
    }
    const keep = v.filter((t) => !t.action?.alive || t.action.alive());
    if (keep.length !== v.length) this.visible.set(keep);
  }, 300);

  dismiss(id: number) {
    this.visible.update((v) => v.filter((t) => t.id !== id));
  }
}
