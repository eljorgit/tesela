import { Component, computed, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { IS_IOS, canPrompt, dismissInstall, dismissedRecently, installed, iosHelpOpen, promptInstall } from '../core/install';

/** Aviso para instalar tesela como app (abajo, en la portada). */
@Component({
  selector: 'app-install-banner',
  imports: [Button, Dialog],
  template: `
    @if (show()) {
      <div class="banner" role="dialog" aria-label="Instalar tesela">
        <span class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <div class="txt">
          <b>Instala tesela como app</b>
          <small>Se abre a pantalla completa y funciona sin conexión.</small>
        </div>
        <p-button label="Instalar" size="small" (onClick)="install()" />
        <button class="x" (click)="close()" aria-label="Cerrar"><i class="bi bi-x-lg"></i></button>
      </div>
    }
    <p-dialog header="Instalar en iPhone o iPad" [visible]="iosHelp()" (visibleChange)="iosHelp.set($event)" appendTo="body" [modal]="true" [draggable]="false" [resizable]="false" [style]="{ width: 'min(360px, 92vw)' }">
      <ol class="steps">
        <li>Abre esta página en <b>Safari</b>.</li>
        <li>Pulsa <b>Compartir</b> <i class="bi bi-box-arrow-up"></i>, abajo (o arriba en el iPad).</li>
        <li>Elige <b>Añadir a pantalla de inicio</b> <i class="bi bi-plus-square"></i>.</li>
      </ol>
    </p-dialog>
  `,
  styles: `
    .banner {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: max(12px, env(safe-area-inset-bottom));
      z-index: 900;
      max-width: 480px;
      margin: 0 auto;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 12px 12px 14px;
      border-radius: 16px;
      background: var(--surface);
      border: 1px solid var(--line);
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.55);
      animation: up 0.3s ease;
    }
    @keyframes up {
      from {
        transform: translateY(20px);
        opacity: 0;
      }
    }
    .mark {
      display: grid;
      grid-template-columns: 11px 7px;
      grid-template-rows: 7px 11px;
      gap: 2px;
      padding: 7px;
      border-radius: 10px;
      background: #000;
      flex: none;
    }
    .mark i {
      background: #fff;
      border-radius: 2px;
    }
    .mark i:nth-child(2),
    .mark i:nth-child(3) {
      opacity: 0.45;
    }
    .txt {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 14px;
    }
    .txt small {
      color: var(--muted);
      font-size: 12px;
    }
    .x {
      border: 0;
      background: none;
      color: var(--muted);
      font-size: 14px;
      padding: 6px;
      cursor: pointer;
    }
    .steps {
      margin: 0;
      padding-left: 20px;
      line-height: 1.9;
    }
  `,
})
export class InstallBanner {
  private readonly closed = signal(dismissedRecently());
  readonly iosHelp = iosHelpOpen;
  /** Sale si el navegador permite instalar, o en iPhone/iPad (donde hay que hacerlo a mano). */
  readonly show = computed(() => !installed() && !this.closed() && (canPrompt() || IS_IOS));

  async install() {
    if (canPrompt()) {
      const ok = await promptInstall();
      if (!ok) this.close();
    } else {
      this.iosHelp.set(true);
    }
  }

  close() {
    dismissInstall();
    this.closed.set(true);
  }
}
