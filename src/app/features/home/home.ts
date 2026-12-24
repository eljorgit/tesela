import { lang, setLang, tr } from '../../core/i18n';
import { openPicker } from '../../core/pick';
import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild, effect, untracked } from '@angular/core';
import { IS_IOS, canPrompt, installed, iosHelpOpen, promptInstall } from '../../core/install';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../core/editor-store';
import { MAX_MEDIA, MAX_SLIDES, POST_RATIOS } from '../../core/models';
import { ReceiveDialog } from '../../shared/receive-dialog';
import { Recents } from './recents';
import { InstallBanner } from '../../shared/install-banner';
import { LangSwitch } from '../../shared/lang-switch';
import { APP_BUILD, APP_VERSION } from '../../license.generated';

@Component({
  selector: 'app-home',
  imports: [Button, Dialog, ReceiveDialog, Recents, InstallBanner, LangSwitch],
  template: `
    <div
      class="drop"
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <!-- Barra fija arriba: instalar, empezar (cuando ya no se ven los botones) e idioma -->
      <header class="top">
        <div class="top-in">
          <a class="brand" href="#top" (click)="$event.preventDefault(); toTop()"><span class="logo"><span></span><span></span><span></span><span></span></span>tesela</a>
          <nav>
            @if (canInstall()) {
              <button class="ghost" data-track="install" (click)="install()" title="Instalar tesela como app">
                <i class="bi bi-download"></i><span class="lbl">Instalar</span>
              </button>
            }
            @if (!ctaVisible()) {
              <button class="start" (click)="toTop()"><i class="bi bi-images"></i><span>Empezar</span></button>
            }
            <app-lang-switch />
          </nav>
        </div>
      </header>

      <section class="hero">
        <div class="copy">
          <h1>Collages de fotos y vídeos para tus redes</h1>
          <p class="sub">
            Monta historias, posts y carruseles en un momento. Para Instagram, TikTok, WhatsApp, Facebook… o donde quieras.
          </p>

          @if (preferred && preferred !== language()) {
            <button type="button" data-no-tr class="suggest" [attr.lang]="preferred" (click)="switchLanguage(preferred)">
              {{ preferred === 'en' ? 'View in English' : 'Ver en español' }} →
            </button>
          }
          <div class="kind" role="radiogroup" aria-label="Qué quieres crear">
            <button role="radio" [attr.aria-checked]="!store.isPost()" [attr.tabindex]="store.isPost() ? -1 : 0" [class.on]="!store.isPost()" (click)="store.setFormat({ kind: 'story' })" (keydown)="kindKey($event)">
              <span class="shape story"></span>
              <span class="kt">
                <b>Historia · 9:16</b>
                <small>Stories, Reels, TikTok, estados de WhatsApp</small>
              </span>
            </button>
            <button role="radio" [attr.aria-checked]="store.isPost()" [attr.tabindex]="store.isPost() ? 0 : -1" [class.on]="store.isPost()" (click)="store.setFormat({ kind: 'post' })" (keydown)="kindKey($event)">
              <span class="shape" [style.aspect-ratio]="ratioCss()"></span>
              <span class="kt">
                <b>Post · {{ store.format().ratio }}{{ store.slides() > 1 ? ' · ' + tr('carrusel') : '' }}</b>
                <small>Publicaciones y carruseles</small>
              </span>
            </button>
          </div>

          @if (store.isPost()) {
            <div class="post-opts">
              <div class="chips">
                @for (r of ratios; track r.value) {
                  <button [class.on]="store.format().ratio === r.value" [attr.aria-pressed]="store.format().ratio === r.value" (click)="store.setFormat({ ratio: r.value })">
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
              <!-- La línea ocupa su sitio siempre, para que la portada no salte al pasar de 1 a 2 diapositivas. -->
              <p class="hint" [style.visibility]="store.slides() > 1 ? 'visible' : 'hidden'" [attr.aria-hidden]="store.slides() > 1 ? null : 'true'">
                Carrusel panorámico: las fotos pueden cruzar de una diapositiva a la siguiente.
              </p>
            </div>
          }

          <div class="cta" #cta>
            <p-button data-track="start-choose-files" label="Elegir fotos y vídeos" icon="bi bi-images" size="large" [loading]="store.loading()" (onClick)="pick(input)" />
            <p-button data-track="start-from-device" label="Desde otro dispositivo" icon="bi bi-qr-code" severity="secondary" [outlined]="true" size="large" (onClick)="receiveOpen.set(true)" />
            @if (store.projects().length) {
              <p-button data-track="open-recent"
                [label]="'Recientes (' + store.projects().length + ')'"
                icon="bi bi-clock-history"
                severity="secondary"
                [text]="true"
                size="large"
                (onClick)="recentsOpen.set(true)"
              />
            }
          </div>
          <input #input type="file" accept="image/*,video/*" multiple hidden (change)="onPick(input)" />
          <p class="trust">
            <span><i class="bi bi-gift"></i> Gratis</span>
            <span><i class="bi bi-person-x"></i> Sin registro</span>
            <span><i class="bi bi-badge-4k"></i> Hasta 4K</span>
            <span><i class="bi bi-wifi-off"></i> Funciona sin conexión</span>
            <span><i class="bi bi-shield-lock"></i> Todo en tu dispositivo</span>
          </p>
        </div>

        <!-- Ejemplos de lo que sale (fotos CC0 montadas al compilar) -->
        <div class="showcase" aria-hidden="true">
          <picture><source type="image/webp" srcset="docs/ejemplo-formas-sm.webp 300w, docs/ejemplo-formas.webp 540w" sizes="(max-width: 600px) 40vw, 200px" /><img src="docs/ejemplo-formas.jpg" alt="" class="s1" width="540" height="960" decoding="async" /></picture>
          <picture><source type="image/webp" srcset="docs/ejemplo-historia-sm.webp 300w, docs/ejemplo-historia.webp 540w" sizes="(max-width: 600px) 40vw, 200px" /><img src="docs/ejemplo-historia.jpg" alt="" class="s2" width="540" height="960" decoding="async" /></picture>
          <picture><source type="image/webp" srcset="docs/ejemplo-cuadricula-sm.webp 300w, docs/ejemplo-cuadricula.webp 540w" sizes="(max-width: 600px) 40vw, 200px" /><img src="docs/ejemplo-cuadricula.jpg" alt="" class="s3" width="540" height="960" decoding="async" /></picture>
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
      padding: 72px 22px 20px;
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
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 30;
      background: rgba(9, 9, 11, 0.82);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid rgba(39, 39, 42, 0.7);
    }
    .top-in {
      max-width: 1120px;
      margin: 0 auto;
      padding: 10px 22px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .start {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      color: var(--bg);
      background: var(--text);
      border: 0;
      border-radius: 999px;
      padding: 7px 14px;
      cursor: pointer;
      animation: pop 0.2s ease;
    }
    @keyframes pop {
      from {
        opacity: 0;
        transform: scale(0.9);
      }
    }
    @media (max-width: 480px) {
      .top-in {
        padding: 8px 14px;
      }
      .ghost .lbl {
        display: none;
      }
    }
    .brand {
      color: var(--text);
      text-decoration: none;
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
      color: #a1a1aa;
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
    .suggest {
      color: var(--muted);
      background: none;
      border: none;
      padding: 8px;
      text-decoration: underline;
      cursor: pointer;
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
    /* Móvil: el botón principal a todo el ancho y los otros dos, a medias, debajo. */
    @media (max-width: 600px) {
      .cta {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
      }
      .cta ::ng-deep .p-button {
        width: 100%;
        justify-content: center;
        white-space: nowrap;
        font-size: 15px;
        padding-left: 10px;
        padding-right: 10px;
      }
      .cta > p-button:not(:first-child) ::ng-deep .p-button {
        font-size: 14px;
      }
      .cta > p-button:nth-child(3) ::ng-deep .p-button {
        border: 1px solid var(--line);
      }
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
    @media (max-width: 600px) {
      .trust {
        justify-content: center;
        text-align: center;
      }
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
    picture {
      display: contents;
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
  readonly pick = openPicker;
  readonly canInstall = computed(() => !installed() && (canPrompt() || IS_IOS));
  /** ¿Se ven los botones de empezar? Si no, la barra de arriba muestra «Empezar». */
  readonly ctaVisible = signal(true);
  private readonly ctaRef = viewChild<ElementRef<HTMLElement>>('cta');
  private io?: IntersectionObserver;

  readonly language = lang;
  readonly switchLanguage = setLang;
  readonly preferred = (() => {
    try {
      const saved = localStorage.getItem('tesela.lang');
      if (saved === 'es' || saved === 'en') return saved === lang() ? undefined : saved;
    } catch { /* Sin almacenamiento se usa la preferencia del navegador. */ }
    const preferred = navigator.languages.map(l => l.slice(0, 2).toLowerCase()).find(l => l === 'es' || l === 'en');
    return preferred === lang() ? undefined : preferred;
  })();

  constructor() {
    // Los enlaces de las guías preparan un formato solo en un editor vacío.
    const preset = /^#crear-(story|post|carousel)$/.exec(location.hash)?.[1];
    if (preset && !this.store.media().length) {
      this.store.setFormat({ kind: preset === 'story' ? 'story' : 'post', ratio: '4:5', slides: preset === 'carousel' ? 3 : 1 });
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    afterNextRender(() => {
      const el = this.ctaRef()?.nativeElement;
      if (!el || typeof IntersectionObserver === 'undefined') return;
      this.io = new IntersectionObserver(([e]) => this.ctaVisible.set(e.isIntersecting), { rootMargin: '-60px 0px 0px 0px' });
      this.io.observe(el);
    });
    inject(DestroyRef).onDestroy(() => this.io?.disconnect());
  }

  async install() {
    if (canPrompt()) await promptInstall();
    else iosHelpOpen.set(true);
  }

  toTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  readonly store = inject(EditorStore);
  readonly over = signal(false);
  readonly receiveOpen = signal(false);
  readonly tr = tr;
  /** Historia / Post se comportan como botones de opción: las flechas cambian la elección. */
  kindKey(e: KeyboardEvent) {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const post = !this.store.isPost();
    this.store.setFormat({ kind: post ? 'post' : 'story' });
    const btns = (e.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('[role=radio]');
    btns?.[post ? 1 : 0]?.focus();
  }
  readonly recentsOpen = signal(false);
  /** Si se borra el último proyecto, la ventana de Recientes se cierra (no se queda vacía). */
  private readonly closeEmptyRecents = effect(() => {
    if (this.recentsOpen() && !this.store.projects().length) untracked(() => this.recentsOpen.set(false));
  });
  readonly max = MAX_MEDIA;
  readonly maxSlides = MAX_SLIDES;
  readonly version = APP_VERSION;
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
