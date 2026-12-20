import { Component, inject, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { EditorStore } from '../../core/editor-store';
import { MAX_MEDIA, MAX_SLIDES, POST_RATIOS } from '../../core/models';
import { ReceiveDialog } from '../../shared/receive-dialog';
import { Recents } from './recents';
import { APP_BUILD, APP_VERSION } from '../../license.generated';
import { LANG } from '../../core/i18n';

@Component({
  selector: 'app-home',
  imports: [Button, ReceiveDialog, Recents],
  template: `
    <div
      class="drop"
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <div class="logo">
        <span></span><span></span><span></span><span></span>
      </div>
      <h1>tesela</h1>
      <p class="sub">Collages de fotos y vídeos para tus historias y posts de Instagram.</p>

      <div class="kind" role="radiogroup" aria-label="Qué quieres crear">
        <button role="radio" [attr.aria-checked]="!store.isPost()" [class.on]="!store.isPost()" (click)="store.setFormat({ kind: 'story' })">
          <span class="shape story"></span>
          <b>Historia</b>
          <small>9:16</small>
        </button>
        <button role="radio" [attr.aria-checked]="store.isPost()" [class.on]="store.isPost()" (click)="store.setFormat({ kind: 'post' })">
          <span class="shape" [style.aspect-ratio]="ratioCss()"></span>
          <b>Post</b>
          <small>{{ store.format().ratio }}{{ store.slides() > 1 ? ' · carrusel' : '' }}</small>
        </button>
      </div>

      @if (store.isPost()) {
        <div class="post-opts">
          <div class="chips">
            @for (r of ratios; track r.value) {
              <button [class.on]="store.format().ratio === r.value" (click)="store.setFormat({ ratio: r.value })">
                {{ r.label }}
              </button>
            }
          </div>
          <div class="slides">
            <span>Diapositivas</span>
            <button aria-label="Menos diapositivas" [disabled]="store.slides() <= 1" (click)="store.setFormat({ slides: store.slides() - 1 })">
              <i class="bi bi-dash"></i>
            </button>
            <b>{{ store.slides() }}</b>
            <button aria-label="Más diapositivas" [disabled]="store.slides() >= maxSlides" (click)="store.setFormat({ slides: store.slides() + 1 })">
              <i class="bi bi-plus"></i>
            </button>
          </div>
          @if (store.slides() > 1) {
            <p class="hint">Carrusel panorámico: las fotos pueden cruzar de una diapositiva a la siguiente.</p>
          }
        </div>
      }

      <p-button
        label="Elegir fotos y vídeos"
        icon="bi bi-images"
        size="large"
        [loading]="store.loading()"
        (onClick)="input.click()"
      />
      <input #input type="file" accept="image/*,video/*" multiple hidden (change)="onPick(input)" />
      <p-button
        label="Desde otro dispositivo"
        icon="bi bi-qr-code"
        severity="secondary"
        [outlined]="true"
        (onClick)="receiveOpen.set(true)"
      />
      <app-receive-dialog [(visible)]="receiveOpen" />

      <app-recents />

      <ul class="facts">
        <li><i class="bi bi-collection"></i> De 1 a {{ max }} archivos</li>
        <li><i class="bi bi-phone"></i> Historias 9:16 y posts · hasta 4K</li>
        <li><i class="bi bi-shield-lock"></i> Todo se procesa en tu dispositivo</li>
      </ul>

      <footer class="credits">
        <span>Hecha por Jorge · <a href="https://malvioapps.com" target="_blank" rel="noopener">MalvioApps</a></span>
        <span>
          <a href="privacidad.html">Privacidad y condiciones</a> ·
          <a href="https://github.com/eljorgit/tesela" target="_blank" rel="noopener">Código</a> ·
          <span [title]="build">v{{ version }}</span> ·
          <a [href]="otherLang.href" [attr.hreflang]="otherLang.lang" data-no-tr>{{ otherLang.label }}</a>
        </span>
      </footer>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      min-height: 100dvh;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .drop {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 18px;
      padding: 48px 28px;
      border-radius: 24px;
      border: 1px dashed transparent;
      max-width: 440px;
      width: 100%;
      transition: border-color 0.2s, background 0.2s;
    }
    .drop.over {
      border-color: var(--muted);
      background: rgba(255, 255, 255, 0.03);
    }
    .logo {
      display: grid;
      grid-template-columns: 22px 14px;
      grid-template-rows: 14px 22px;
      gap: 4px;
    }
    .logo span {
      background: var(--text);
      border-radius: 4px;
    }
    .logo span:nth-child(2),
    .logo span:nth-child(3) {
      opacity: 0.45;
    }
    h1 {
      margin: 0;
      font-size: 34px;
      font-weight: 600;
      letter-spacing: -0.04em;
    }
    .sub {
      margin: -8px 0 10px;
      color: var(--muted);
      line-height: 1.5;
    }
    .kind {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      width: 100%;
    }
    .kind button {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 14px 8px 10px;
      border-radius: 14px;
      border: 1px solid var(--line, #27272a);
      background: transparent;
      color: var(--muted);
      font: inherit;
      cursor: pointer;
    }
    .kind button.on {
      border-color: var(--text);
      color: var(--text);
      background: rgba(255, 255, 255, 0.04);
    }
    .kind b {
      font-weight: 600;
    }
    .kind small {
      font-size: 11px;
      opacity: 0.7;
    }
    .shape {
      height: 34px;
      border: 2px solid currentColor;
      border-radius: 4px;
      margin-bottom: 4px;
    }
    .shape.story {
      aspect-ratio: 9 / 16;
    }
    .post-opts {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      width: 100%;
      margin-top: -6px;
    }
    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: center;
    }
    .chips button,
    .slides button {
      border: 1px solid var(--line, #27272a);
      background: transparent;
      color: var(--muted);
      border-radius: 999px;
      padding: 5px 12px;
      font: inherit;
      font-size: 13px;
      cursor: pointer;
    }
    .chips button.on {
      border-color: var(--text);
      color: var(--text);
    }
    .slides {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      color: var(--muted);
    }
    .slides button {
      padding: 3px 9px;
    }
    .slides button:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .slides b {
      color: var(--text);
      min-width: 1.5em;
    }
    .hint {
      margin: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .facts {
      list-style: none;
      padding: 0;
      margin: 14px 0 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
    }
    .credits {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 22px;
      font-size: 12px;
      color: var(--muted);
      opacity: 0.85;
    }
    .credits a {
      color: inherit;
      text-underline-offset: 2px;
    }
    .facts i {
      margin-right: 6px;
    }
  `,
})
export class Home {
  readonly store = inject(EditorStore);
  readonly over = signal(false);
  readonly receiveOpen = signal(false);
  readonly max = MAX_MEDIA;
  readonly maxSlides = MAX_SLIDES;
  readonly version = APP_VERSION;
  readonly otherLang = LANG === 'es' ? { href: 'en/', lang: 'en', label: 'English' } : { href: './', lang: 'es', label: 'Español' };
  readonly build = `Compilada el ${APP_BUILD}`;
  readonly ratios = POST_RATIOS;
  readonly ratioCss = () => this.store.format().ratio.replace(':', ' / ');

  onPick(input: HTMLInputElement) {
    if (input.files?.length) this.store.addFiles(input.files);
    input.value = '';
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    this.over.set(false);
    if (e.dataTransfer?.files.length) this.store.addFiles(e.dataTransfer.files);
  }
}
