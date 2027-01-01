import { TranslatePipe } from '@ngx-translate/core';
import { Component } from '@angular/core';
import { Lang, lang } from '../core/i18n';
import { altHref, switchLang } from '../core/pages';

/** Selector de idioma: banderita + ES / EN. */
@Component({
  selector: 'app-lang-switch',
  imports: [TranslatePipe],
  template: `
    <div class="t-lang" role="group" [attr.aria-label]="'LANG_SWITCH.LANGUAGE' | translate">
      <a [href]="lang() && altHref('es')" hreflang="es" [class.on]="lang() === 'es'" [attr.aria-current]="lang() === 'es' ? 'true' : null" (click)="pick($event, 'es')" aria-label="ES · Español">
        <span class="flag">
          <svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true">
            <rect width="30" height="20" fill="#c60b1e" />
            <rect y="5" width="30" height="10" fill="#ffc400" />
          </svg>
        </span>
        ES
      </a>
      <a [href]="lang() && altHref('en')" hreflang="en" [class.on]="lang() === 'en'" [attr.aria-current]="lang() === 'en' ? 'true' : null" (click)="pick($event, 'en')" aria-label="EN · English">
        <span class="flag">
          <svg viewBox="0 0 60 30" width="18" height="12" aria-hidden="true">
            <clipPath id="ls-uk"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
            <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
            <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6" />
            <path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#ls-uk)" stroke="#C8102E" stroke-width="4" />
            <path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10" />
            <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6" />
          </svg>
        </span>
        EN
      </a>
    </div>
  `,
})
export class LangSwitch {
  readonly lang = lang;
  readonly altHref = altHref;

  /** Cambia de idioma al momento, sin recargar la página. */
  pick(e: Event, l: Lang) {
    e.preventDefault();
    switchLang(l);
  }
}
