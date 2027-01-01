import { TranslatePipe } from '@ngx-translate/core';
import { Component, computed, input, output } from '@angular/core';
import { IS_IOS, canPrompt, installed, iosHelpOpen, promptInstall } from '../core/install';
import { homeHref } from '../core/pages';
import { LangSwitch } from './lang-switch';

/**
 * Barra fija de arriba, la misma en la portada, las guías y la privacidad: marca, instalar, empezar e idioma.
 * Sus estilos están en styles.scss: el HTML de las guías ya la trae pintada (topBar en scripts/landing.mjs).
 */
@Component({
  selector: 'app-top-bar',
  imports: [TranslatePipe, LangSwitch],
  template: `
    <header class="t-bar">
      <div class="t-in">
        <a class="t-brand" [href]="home()" (click)="press($event)"><span class="t-logo"><span></span><span></span><span></span><span></span></span>tesela</a>
        <nav>
          @if (canInstall()) {
            <button class="t-ghost" data-track="install" (click)="install()" [title]="'TOP_BAR.INSTALL_TESELA_AS_AN_APP' | translate" [attr.aria-label]="'TOP_BAR.INSTALL_TESELA_AS_AN_APP' | translate">
              <i class="bi bi-download" aria-hidden="true"></i><span class="lbl">{{ 'COMMON.INSTALL' | translate }}</span>
            </button>
          }
          @if (start()) {
            <button class="t-start" (click)="toTop.emit()"><i class="bi bi-images" aria-hidden="true"></i><span>{{ 'TOP_BAR.START' | translate }}</span></button>
          }
          <app-lang-switch />
        </nav>
      </div>
    </header>
  `,
})
export class TopBar {
  /** Enseña «Empezar» (en la portada, solo cuando ya no se ven sus botones). */
  readonly start = input(false);
  /** Fuera de la portada no está la ventana con los pasos del iPhone: solo se ofrece si el navegador instala. */
  readonly iosHelp = input(true);
  readonly toTop = output<void>();
  readonly home = homeHref;
  readonly canInstall = computed(() => !installed() && (canPrompt() || (IS_IOS && this.iosHelp())));

  press(e: MouseEvent) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    this.toTop.emit();
  }

  async install() {
    if (canPrompt()) await promptInstall();
    else iosHelpOpen.set(true);
  }
}
