import { TranslatePipe } from '@ngx-translate/core';
import { Component, computed, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { IS_IOS, canPrompt, dismissInstall, dismissedRecently, installed, iosHelpOpen, promptInstall } from '../core/install';

/** Aviso para instalar tesela como app (abajo, en la portada). */
@Component({
  selector: 'app-install-banner',
  imports: [TranslatePipe, Button, Dialog],
  template: `
    @if (show()) {
      <div class="banner" role="dialog" [attr.aria-label]="'INSTALL_BANNER.INSTALL_TESELA' | translate">
        <span class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <div class="txt">
          <b>{{ 'INSTALL_BANNER.INSTALL_TESELA_AS_AN_APP' | translate }}</b>
          <small>{{ 'INSTALL_BANNER.OPENS_FULL_SCREEN_AND_WORKS_OFFLINE' | translate }}</small>
        </div>
        <p-button [label]="'COMMON.INSTALL' | translate" size="small" (onClick)="install()" />
        <button class="x" (click)="close()" [attr.aria-label]="'COMMON.CLOSE' | translate"><i class="bi bi-x-lg"></i></button>
      </div>
    }
    <p-dialog [header]="'INSTALL_BANNER.INSTALL_ON_IPHONE_OR_IPAD' | translate" [visible]="iosHelp()" (visibleChange)="iosHelp.set($event)" appendTo="body" [modal]="true" [draggable]="false" [resizable]="false" [style]="{ width: 'min(360px, 92vw)' }">
      <ol class="steps">
        <li>{{ 'INSTALL_BANNER.OPEN_THIS_PAGE_IN' | translate }} <b>Safari</b>.</li>
        <li>{{ 'INSTALL_BANNER.TAP' | translate }} <b>{{ 'COMMON.SHARE' | translate }}</b> <i class="bi bi-box-arrow-up"></i>{{ 'INSTALL_BANNER.AT_THE_BOTTOM_OR_TOP_ON' | translate }}</li>
        <li>{{ 'INSTALL_BANNER.CHOOSE' | translate }} <b>{{ 'INSTALL_BANNER.ADD_TO_HOME_SCREEN' | translate }}</b> <i class="bi bi-plus-square"></i>.</li>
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
    /* El icono va pegado a su palabra pero con aire (el espacio entre </b> y <i> no llega a la página). */
    .steps .bi {
      margin-left: 0.3em;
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
