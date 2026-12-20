import { Component, effect, inject, signal } from '@angular/core';
import { EditorStore } from '../core/editor-store';

/** Avisos discretos (sin depender de servicios extra). */
@Component({
  selector: 'app-toasts',
  template: `
    @for (t of visible(); track t.id) {
      <div class="toast" (click)="dismiss(t.id)">{{ t.text }}</div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      left: 50%;
      bottom: 24px;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      gap: 8px;
      z-index: 2000;
      width: min(420px, 92vw);
      pointer-events: none;
    }
    .toast {
      pointer-events: auto;
      background: #f4f4f5;
      color: #0b0b0d;
      font-size: 13px;
      padding: 10px 14px;
      border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
      animation: in 0.2s ease-out;
    }
    @keyframes in {
      from { opacity: 0; transform: translateY(8px); }
    }
  `,
})
export class Toasts {
  private store = inject(EditorStore);
  readonly visible = signal<{ id: number; text: string }[]>([]);
  private seen = 0;
  private n = 0;

  constructor() {
    effect(() => {
      const msgs = this.store.messages();
      const fresh = msgs.slice(this.seen);
      this.seen = msgs.length;
      for (const text of fresh) {
        const id = ++this.n;
        this.visible.update((v) => [...v, { id, text }]);
        setTimeout(() => this.dismiss(id), 4500);
      }
    });
  }

  dismiss(id: number) {
    this.visible.update((v) => v.filter((t) => t.id !== id));
  }
}
