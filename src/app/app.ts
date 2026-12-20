import { Component, inject } from '@angular/core';
import { EditorStore } from './core/editor-store';
import { Editor } from './features/editor/editor';
import { Home } from './features/home/home';
import { Toasts } from './shared/toasts';
import { Send } from './features/send/send';
import { SEND_HASH } from './core/transfer';

@Component({
  selector: 'app-root',
  imports: [Home, Editor, Toasts, Send],
  template: `
    @if (sending) {
      <app-send />
    } @else if (store.media().length) {
      <app-editor />
    } @else {
      <app-home />
    }
    <app-toasts />
  `,
})
export class App {
  readonly store = inject(EditorStore);

  /** El móvil abre la web desde el QR para enviar fotos a otro dispositivo. */
  readonly sending = location.hash.includes(SEND_HASH);

  constructor() {
    if (!this.sending) this.store.restoreSession();
  }
}
