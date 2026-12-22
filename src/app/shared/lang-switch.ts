import { Component } from '@angular/core';
import { Lang, lang, setLang } from '../core/i18n';

/** Banderas dibujadas (los emojis de bandera salen como letras en Windows). */
export const FLAG_ES =
  '<svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true"><rect width="30" height="20" fill="#c60b1e"/><rect y="5" width="30" height="10" fill="#ffc400"/></svg>';
export const FLAG_EN =
  '<svg viewBox="0 0 60 30" width="18" height="12" aria-hidden="true"><clipPath id="t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath><path d="M0,0 v30 h60 v-30 z" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#t)" stroke="#C8102E" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></svg>';

/** Guarda el idioma elegido para que la web no lo vuelva a cambiar sola. */
export function rememberLang(l: 'es' | 'en') {
  try {
    localStorage.setItem('tesela.lang', l);
  } catch {
    /* sin almacenamiento */
  }
}

/** Selector de idioma: banderita + ES / EN. */
@Component({
  selector: 'app-lang-switch',
  template: `
    <div class="sw" role="group" [attr.aria-label]="lang() === 'en' ? 'Language' : 'Idioma'" data-no-tr>
      <a [href]="esHref()" hreflang="es" [class.on]="lang() === 'es'" [attr.aria-current]="lang() === 'es' ? 'true' : null" (click)="pick($event, 'es')" aria-label="ES · Español">
        <span class="flag">
          <svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true">
            <rect width="30" height="20" fill="#c60b1e" />
            <rect y="5" width="30" height="10" fill="#ffc400" />
          </svg>
        </span>
        ES
      </a>
      <a [href]="enHref()" hreflang="en" [class.on]="lang() === 'en'" [attr.aria-current]="lang() === 'en' ? 'true' : null" (click)="pick($event, 'en')" aria-label="EN · English">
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
  styles: `
    .sw {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 2px;
      gap: 2px;
    }
    a {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      text-decoration: none;
    }
    a.on {
      background: rgba(255, 255, 255, 0.1);
      color: var(--text);
    }
    .flag {
      display: inline-flex;
      width: 18px;
      height: 12px;
      border-radius: 2px;
      overflow: hidden;
      box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.15);
    }
  `,
})
export class LangSwitch {
  readonly lang = lang;
  // La base de la página es siempre la raíz de la web (./ en español, ../ en /en/).
  esHref = () => './';
  enHref = () => 'en/';

  /** Cambia de idioma al momento, sin recargar la página. */
  pick(e: Event, l: Lang) {
    e.preventDefault();
    setLang(l);
  }
}
