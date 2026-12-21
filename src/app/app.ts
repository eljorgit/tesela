import { Component, effect, inject } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { EditorStore } from './core/editor-store';
import { Editor } from './features/editor/editor';
import { Home } from './features/home/home';
import { Toasts } from './shared/toasts';
import { Send } from './features/send/send';
import { fetchTarget, sendTarget } from './core/transfer';
import { Fetch } from './features/fetch/fetch';

@Component({
  selector: 'app-root',
  imports: [Home, Editor, Toasts, Send, Fetch],
  template: `
    @if (sending) {
      @defer {
        <app-send />
      }
    } @else if (fetching) {
      @defer {
        <app-fetch />
      }
    } @else if (store.media().length) {
      <!-- El editor se carga aparte (la portada arranca antes) y se descarga en cuanto hay un rato libre. -->
      @defer (prefetch on idle) {
        <app-editor />
      } @loading (minimum 0ms) {
        <div class="boot-editor" role="status">
          <span class="spin" aria-hidden="true"></span>
          <span>Abriendo el editor…</span>
        </div>
      }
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
  /** El móvil abre la web desde el QR de «Enviar a otro dispositivo» para recibir lo exportado. */
  readonly fetching = !this.sending && !!fetchTarget();

  constructor() {
    // En la portada se ve la página completa (con scroll); en el editor, solo la app.
    effect(() => document.body.classList.toggle('home', !this.sending && !this.fetching && !this.store.media().length));
    if (!this.sending && !this.fetching) this.store.restoreSession();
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
