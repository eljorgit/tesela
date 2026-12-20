import { Component, inject, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../core/editor-store';
import { MAX_MEDIA, MAX_SLIDES, POST_RATIOS } from '../../core/models';
import { ReceiveDialog } from '../../shared/receive-dialog';
import { Recents } from './recents';
import { InstallBanner } from '../../shared/install-banner';
import { APP_BUILD, APP_VERSION } from '../../license.generated';
import { LANG } from '../../core/i18n';

@Component({
  selector: 'app-home',
  imports: [Button, Dialog, ReceiveDialog, Recents, InstallBanner],
  template: `
    <div
      class="drop"
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <header class="top">
        <span class="brand"><span class="logo"><span></span><span></span><span></span><span></span></span>tesela</span>
        <nav>
          @if (store.projects().length) {
            <button class="ghost" (click)="recentsOpen.set(true)">
              <i class="bi bi-clock-history"></i><span>Recientes</span><b>{{ store.projects().length }}</b>
            </button>
          }
          <a class="ghost" [href]="otherLang.href" [attr.hreflang]="otherLang.lang" data-no-tr>{{ otherLang.label }}</a>
        </nav>
      </header>

      <section class="hero">
        <div class="copy">
          <p class="eyebrow">Gratis · sin registro · sin subir tus fotos</p>
          <h1>Collages de fotos y vídeos para tus redes</h1>
          <p class="sub">
            Monta historias, posts y carruseles en un momento. Para Instagram, TikTok, WhatsApp, Facebook… o donde quieras.
          </p>

          <div class="kind" role="radiogroup" aria-label="Qué quieres crear">
            <button role="radio" [attr.aria-checked]="!store.isPost()" [class.on]="!store.isPost()" (click)="store.setFormat({ kind: 'story' })">
              <span class="shape story"></span>
              <span class="kt">
                <b>Historia · 9:16</b>
                <small>Stories, Reels, TikTok, estados de WhatsApp</small>
              </span>
            </button>
            <button role="radio" [attr.aria-checked]="store.isPost()" [class.on]="store.isPost()" (click)="store.setFormat({ kind: 'post' })">
              <span class="shape" [style.aspect-ratio]="ratioCss()"></span>
              <span class="kt">
                <b>Post · {{ store.format().ratio }}{{ store.slides() > 1 ? ' · carrusel' : '' }}</b>
                <small>Publicaciones y carruseles</small>
              </span>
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

          <div class="cta">
            <p-button label="Elegir fotos y vídeos" icon="bi bi-images" size="large" [loading]="store.loading()" (onClick)="input.click()" />
            <p-button label="Desde otro dispositivo" icon="bi bi-qr-code" severity="secondary" [outlined]="true" size="large" (onClick)="receiveOpen.set(true)" />
          </div>
          <input #input type="file" accept="image/*,video/*" multiple hidden (change)="onPick(input)" />
          <p class="trust">
            <span><i class="bi bi-badge-4k"></i> Hasta 4K</span>
            <span><i class="bi bi-wifi-off"></i> Funciona sin conexión</span>
            <span><i class="bi bi-shield-lock"></i> Todo en tu dispositivo</span>
          </p>
        </div>

        <!-- Ejemplos de lo que sale (fotos CC0 montadas al compilar) -->
        <div class="showcase" aria-hidden="true">
          <img src="docs/ejemplo-formas.jpg" alt="" class="s1" />
          <img src="docs/ejemplo-historia.jpg" alt="" class="s2" />
          <img src="docs/ejemplo-cuadricula.jpg" alt="" class="s3" />
        </div>
      </section>

      <button class="more" (click)="scrollDown()" aria-label="Ver más"><i class="bi bi-chevron-down"></i></button>

      <app-receive-dialog [(visible)]="receiveOpen" />
      <p-dialog
        header="Recientes"
        [visible]="recentsOpen()"
        (visibleChange)="recentsOpen.set($event)"
        [modal]="true"
        [draggable]="false"
        [resizable]="false"
        [dismissableMask]="true"
        appendTo="body"
        [style]="{ width: 'min(640px, 94vw)' }"
      >
        <app-recents />
      </p-dialog>
      <app-install-banner />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .drop {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      padding: 16px 22px 20px;
      max-width: 1120px;
      margin: 0 auto;
      transition: background 0.15s;
    }
    .drop.over {
      background: rgba(255, 255, 255, 0.04);
      outline: 2px dashed var(--line);
      outline-offset: -8px;
      border-radius: 20px;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 700;
      font-size: 20px;
      letter-spacing: -0.03em;
    }
    .logo {
      display: grid;
      grid-template-columns: 13px 8px;
      grid-template-rows: 8px 13px;
      gap: 3px;
    }
    .logo span {
      background: var(--text);
      border-radius: 3px;
    }
    .logo span:nth-child(2),
    .logo span:nth-child(3) {
      opacity: 0.45;
    }
    nav {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .ghost {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: inherit;
      font-size: 13px;
      color: var(--text);
      background: transparent;
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 6px 12px;
      text-decoration: none;
      cursor: pointer;
    }
    .ghost b {
      font-size: 11px;
      background: var(--text);
      color: var(--bg);
      border-radius: 999px;
      padding: 0 6px;
    }
    .hero {
      flex: 1;
      display: grid;
      grid-template-columns: 1fr;
      align-items: center;
      gap: 28px;
      padding: 28px 0 8px;
    }
    .copy {
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 560px;
    }
    .eyebrow {
      margin: 0;
      font-size: 12px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }
    h1 {
      margin: 0;
      font-size: clamp(32px, 8.5vw, 56px);
      line-height: 1.04;
      letter-spacing: -0.04em;
    }
    .sub {
      margin: 0;
      color: var(--muted);
      font-size: 16px;
      line-height: 1.5;
    }
    .kind {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .kind button {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--muted);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .kind button.on {
      border-color: var(--text);
      color: var(--text);
      background: rgba(255, 255, 255, 0.04);
    }
    .kt {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .kt b {
      font-weight: 600;
      font-size: 14px;
    }
    .kt small {
      font-size: 11px;
      opacity: 0.75;
      line-height: 1.3;
    }
    .shape {
      height: 34px;
      border: 2px solid currentColor;
      border-radius: 4px;
      flex: none;
    }
    .shape.story {
      aspect-ratio: 9 / 16;
    }
    .post-opts {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .chips {
      display: flex;
      gap: 6px;
      flex-wrap: wrap;
    }
    .chips button,
    .slides button {
      border: 1px solid var(--line);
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
      text-align: center;
    }
    .hint {
      margin: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .cta {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .trust {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      margin: 0;
      font-size: 12px;
      color: var(--muted);
    }
    .trust i {
      margin-right: 4px;
    }
    .showcase {
      position: relative;
      height: 340px;
      max-width: 520px;
      width: 100%;
      margin: 0 auto;
    }
    .showcase img {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 34%;
      height: auto;
      border-radius: 18px;
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
      border: 1px solid rgba(255, 255, 255, 0.08);
    }
    .s1 {
      transform: translate(-125%, -50%) rotate(-7deg) scale(0.9);
    }
    .s2 {
      transform: translate(-50%, -52%);
      z-index: 1;
    }
    .s3 {
      transform: translate(25%, -50%) rotate(7deg) scale(0.9);
    }
    .more {
      border: 0;
      background: none;
      cursor: pointer;
      align-self: center;
      color: var(--muted);
      font-size: 20px;
      padding: 4px 10px;
      animation: bob 2s ease-in-out infinite;
    }
    @keyframes bob {
      50% {
        transform: translateY(4px);
      }
    }
    @media (min-width: 900px) {
      .hero {
        grid-template-columns: 1.1fr 1fr;
        gap: 40px;
      }
      .showcase {
        height: 520px;
      }
    }
    @media (max-width: 420px) {
      .kind button {
        flex-direction: column;
        align-items: flex-start;
      }
      .showcase {
        height: 260px;
      }
    }
  `,
})
export class Home {
  readonly store = inject(EditorStore);
  readonly over = signal(false);
  readonly receiveOpen = signal(false);
  readonly recentsOpen = signal(false);
  readonly max = MAX_MEDIA;
  readonly maxSlides = MAX_SLIDES;
  readonly version = APP_VERSION;
  readonly otherLang = LANG === 'es' ? { href: 'en/', lang: 'en', label: 'English' } : { href: './', lang: 'es', label: 'Español' };
  readonly build = `Compilada el ${APP_BUILD}`;
  readonly ratios = POST_RATIOS;
  readonly ratioCss = () => this.store.format().ratio.replace(':', ' / ');

  scrollDown() {
    document.getElementById('landing')?.scrollIntoView({ behavior: 'smooth' });
  }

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
