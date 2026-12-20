import { Component, effect, inject } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { EditorStore } from './core/editor-store';
import { Editor } from './features/editor/editor';
import { Home } from './features/home/home';
import { Toasts } from './shared/toasts';
import { Send } from './features/send/send';
import { sendTarget } from './core/transfer';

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
  readonly sending = !!sendTarget();

  constructor() {
    // En la portada se ve la página completa (con scroll); en el editor, solo la app.
    effect(() => document.body.classList.toggle('home', !this.sending && !this.store.media().length));
    if (!this.sending) this.store.restoreSession();
    this.store.importTemplateFromUrl();
    // Aviso cuando se ha descargado una versión nueva de la web.
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      sw.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY') {
          this.store.notify('Hay una versión nueva de tesela.', {
            label: 'Recargar ahora',
            icon: 'bi bi-arrow-clockwise',
            run: async () => {
              await this.store.saveNow(); // no se pierde nada de la historia
              await sw.activateUpdate().catch(() => undefined);
              location.reload();
            },
          });
        }
      });
    }
  }
}
