import { TranslatePipe } from '@ngx-translate/core';
import { Component, effect, inject, untracked } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { PrimeNG } from 'primeng/config';
import { lang, tr } from './core/i18n';
import { go, homeHref, onPage } from './core/pages';
import { EditorStore } from './core/editor-store';
import { Editor } from './features/editor/editor';
import { Home } from './features/home/home';
import { TopBar } from './shared/top-bar';
import { Toasts } from './shared/toasts';
import { Send } from './features/send/send';
import { fetchTarget, sendTarget } from './core/transfer';
import { Fetch } from './features/fetch/fetch';

@Component({
  selector: 'app-root',
  imports: [TranslatePipe, Home, Editor, Toasts, Send, Fetch, TopBar],
  template: `
    @if (sending) {
      @defer {
        <app-send />
      }
    } @else if (fetching) {
      @defer {
        <app-fetch />
      }
    } @else if (onPage()) {
      <!-- Guías y privacidad: el texto va en el HTML (#page); la app pone la barra. -->
      <app-top-bar [start]="true" [iosHelp]="false" (toTop)="goHome()" />
    } @else if (store.media().length) {
      <!-- El editor se carga aparte (la portada arranca antes) y se descarga en cuanto hay un rato libre. -->
      @defer (prefetch on idle) {
        <app-editor />
      } @loading (minimum 0ms) {
        <div class="boot-editor" role="status">
          <span class="spin" aria-hidden="true"></span>
          <span>{{ 'APP.OPENING_THE_EDITOR' | translate }}</span>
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

  readonly onPage = onPage;
  readonly goHome = () => go(homeHref());

  constructor() {
    // En la portada se ve la página completa (con scroll); en el editor, solo la app.
    effect(() => document.body.classList.toggle('home', !this.sending && !this.fetching && !onPage() && !this.store.media().length));
    // Lo que PrimeNG dice solo al lector de pantalla (nombre de la lista, «1 elegido»…), en el idioma de la página.
    const png = inject(PrimeNG);
    effect(() => {
      lang();
      png.setTranslation({
        selectionMessage: tr('PRIMENG.SELECTED'),
        emptySelectionMessage: tr('PRIMENG.NOTHING_SELECTED'),
        emptyMessage: tr('PRIMENG.NO_OPTIONS'),
        emptyFilterMessage: tr('PRIMENG.NO_RESULTS'),
        aria: { listLabel: tr('PRIMENG.OPTIONS'), close: tr('COMMON.CLOSE') },
      });
    });
    if (!this.sending && !this.fetching) {
      // «Crear un carrusel» en una guía (#crear-…) empieza de cero: lo que hubiera abierto queda en Recientes.
      const preset = () => location.hash.startsWith('#crear-');
      let restored = false;
      const enter = () => {
        if (preset() && this.store.media().length) void this.store.closeProject();
        else if (preset()) void this.store.refreshProjects();
        else if (!restored) void this.store.restoreSession();
        restored = true;
      };
      // En una guía no se abre el proyecto guardado: se espera a que se vaya a la portada.
      if (!onPage()) enter();
      let was = onPage();
      effect(() => {
        const page = onPage();
        if (was && !page) untracked(enter);
        was = page;
      });
    }
    this.store.importTemplateFromUrl();
    // Aviso cuando se ha descargado una versión nueva de la web.
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      // Se busca al entrar y cada 10 minutos, para no quedarse días con una versión vieja.
      setTimeout(() => sw.checkForUpdate().catch(() => undefined), 5000);
      setInterval(() => sw.checkForUpdate().catch(() => undefined), 10 * 60 * 1000);
      sw.versionUpdates.subscribe((e) => {
        if (e.type === 'VERSION_READY' && !this.store.media().length && !this.store.loading() && !this.sending && !this.fetching && !document.querySelector('.pick-sheet, [role="dialog"]')) {
          // En la portada no hay nada que perder: se pasa a la versión nueva sin preguntar.
          sw.activateUpdate()
            .catch(() => undefined)
            .then(() => location.reload());
          return;
        }
        if (e.type === 'VERSION_READY') {
          this.store.notify(() => tr('APP.A_NEW_VERSION_OF_TESELA_IS'), {
            get label() {
        return tr('APP.RELOAD_NOW');
      },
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
