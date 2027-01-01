import { TranslatePipe } from '@ngx-translate/core';
import { Component, computed, inject, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { InputText } from 'primeng/inputtext';
import { EditorStore } from '../../../core/editor-store';
import { SHARE_ICON } from '../../../core/platform';
import { sceneGeometry } from '../../../core/render';
import { baseSize } from '../../../core/models';
import { polyToSvg } from '../../../core/shapes';
import { Template, formatLabel, sameFormat, templateLink } from '../../../core/templates';
import { tr } from '../../../core/i18n';

const TW = 36;
const TH = 64;

/** "Mis plantillas": guardar el diseño actual, aplicarlo y compartirlo por enlace o QR. */
@Component({
  selector: 'app-templates-section',
  imports: [TranslatePipe, Button, Dialog, InputText],
  template: `
    <div class="label between">
      <span><i class="bi bi-bookmark-star"></i> {{ 'TEMPLATES_SECTION.MY_TEMPLATES' | translate }}</span>
      @if (!naming()) {
        <button class="link add" (click)="startNaming()"><i class="bi bi-plus"></i> {{ 'TEMPLATES_SECTION.SAVE_THIS_LAYOUT' | translate }}</button>
      }
    </div>

    @if (naming()) {
      <div class="name-row">
        <input data-tpl-name
          pInputText
          #nameInput
          [value]="name()"
          (input)="name.set($any($event.target).value)"
          (keydown.enter)="save()"
          (keydown.escape)="cancelNaming()"
          [placeholder]="'TEMPLATES_SECTION.TEMPLATE_NAME' | translate"
          maxlength="40"
        />
        <p-button [label]="'TEMPLATES_SECTION.SAVE' | translate" size="small" (onClick)="save()" />
        <p-button icon="bi bi-x-lg" [text]="true" severity="secondary" size="small" (onClick)="cancelNaming()" [ariaLabel]="'COMMON.CANCEL' | translate" />
      </div>
    }

    @if (cards().length) {
      <div class="tpl-list">
        @for (c of cards(); track c.t.id) {
          <div class="tpl" [class.off]="!c.fits">
            <button class="tpl-main" [disabled]="!c.fits" (click)="store.applyTemplate(c.t)">
              <svg aria-hidden="true" [attr.viewBox]="'0 0 ' + c.tw + ' ' + c.th" [attr.width]="c.tw" [attr.height]="c.th">
                <rect [attr.width]="c.tw" [attr.height]="c.th" rx="3" [attr.fill]="c.bg" />
                @for (p of c.polys; track $index) {
                  <polygon [attr.points]="p" />
                }
              </svg>
              <span class="tpl-name">{{ c.t.name }}</span>
              <span class="tpl-meta">{{ (c.t.count === 1 ? 'TEMPLATES_SECTION.PHOTO' : 'TEMPLATES_SECTION.PHOTOS') | translate: { p1: c.t.count, p2: c.fmt } }}</span>
            </button>
            <div class="tpl-actions">
              <button (click)="openShare(c.t)" [attr.aria-label]="tr('TEMPLATES_SECTION.SHARE_TEMPLATE') + ': ' + c.t.name" [title]="tr('TEMPLATES_SECTION.SHARE_TEMPLATE')"><i [class]="shareIcon"></i></button>
              <button (click)="store.deleteTemplate(c.t.id)" [attr.aria-label]="tr('TEMPLATES_SECTION.DELETE_TEMPLATE') + ': ' + c.t.name" [title]="tr('TEMPLATES_SECTION.DELETE_TEMPLATE')"><i class="bi bi-trash3"></i></button>
            </div>
          </div>
        }
      </div>
      <p class="hint">{{ 'TEMPLATES_SECTION.TEMPLATES_SAVE_THE_LAYOUT_NOT_THE' | translate }}</p>
    } @else if (!naming()) {
      <p class="hint">{{ 'TEMPLATES_SECTION.SAVE_A_LAYOUT_YOU_LIKE_CELLS' | translate }}</p>
    }

    <p-dialog
      [header]="tr('TEMPLATES_SECTION.SHARE', { p1: sharedName })"
      [visible]="!!sharing()"
      (visibleChange)="!$event && sharing.set(null)"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="true"
      [style]="{ width: 'min(380px, 94vw)' }"
    >
      <div class="share-body">
        <p class="hint">{{ 'TEMPLATES_SECTION.SCAN_IT_OR_OPEN_THE_LINK' | translate }}</p>
        @if (qr()) {
          <img class="qr" [src]="qr()" [alt]="'TEMPLATES_SECTION.TEMPLATE_QR_CODE' | translate" />
        }
        <div class="share-actions">
          <p-button [label]="'COMMON.COPY_LINK' | translate" icon="bi bi-copy" severity="secondary" [outlined]="true" (onClick)="copy()" />
          @if (canShareLink) {
            <p-button [label]="'COMMON.SHARE' | translate" [icon]="shareIcon" (onClick)="shareLink()" />
          }
        </div>
        @if (copied()) {
          <div class="hint center">{{ 'COMMON.LINK_COPIED' | translate }}</div>
        }
      </div>
    </p-dialog>
  `,
  styleUrl: './panels.scss',
  styles: `
    .name-row {
      display: flex;
      gap: 6px;
      align-items: center;
      input {
        flex: 1;
        min-width: 0;
        font-size: 16px;
      }
    }
    .tpl-list {
      display: flex;
      gap: 10px;
      overflow-x: auto;
      padding-bottom: 6px;
    }
    .tpl {
      flex: none;
      width: 96px;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 8px 6px 6px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      &.off {
        opacity: 0.45;
      }
    }
    .tpl-main {
      font: inherit;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      background: none;
      border: none;
      color: var(--text);
      cursor: pointer;
      padding: 0;
      width: 100%;
      polygon {
        fill: #d4d4d8;
        /* Sin separación, las celdas se tocan: una línea oscura deja ver cada una. */
        stroke: #52525b;
        stroke-width: 1;
        stroke-linejoin: round;
      }
      &:disabled {
        cursor: default;
      }
    }
    .tpl-name {
      font-size: 12px;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tpl-meta {
      font-size: 10px;
      color: var(--muted);
    }
    .tpl-actions {
      display: flex;
      gap: 2px;
      button {
        background: none;
        border: none;
        color: var(--muted);
        padding: 6px 8px;
        border-radius: 8px;
        cursor: pointer;
        &:hover {
          color: var(--text);
          background: rgba(255, 255, 255, 0.06);
        }
      }
    }
    .share-body {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .qr {
      width: 230px;
      height: 230px;
      align-self: center;
      background: #fff;
      border-radius: 12px;
      padding: 10px;
      image-rendering: pixelated;
    }
    .share-actions {
      display: flex;
      gap: 8px;
      justify-content: center;
    }
    .center {
      text-align: center;
    }
  `,
})
export class TemplatesSection {
  readonly tr = tr;
  readonly store = inject(EditorStore);
  readonly TW = TW;
  readonly TH = TH;
  readonly shareIcon = SHARE_ICON;
  readonly naming = signal(false);
  readonly name = signal('');
  readonly sharing = signal<Template | null>(null);
  /** Nombre de la última plantilla compartida: el título lo conserva mientras el cuadro se cierra. */
  sharedName = '';
  readonly qr = signal('');
  readonly copied = signal(false);
  readonly canShareLink = typeof navigator !== 'undefined' && !!navigator.share;

  readonly cards = computed(() => {
    const n = this.store.media().length;
    return this.store.templates().map((t) => {
      // Miniatura de 64 px de alto (o 72 de ancho si es un carrusel muy largo).
      const B = baseSize(t.format);
      const k = Math.min(TH / B.h, 72 / B.w);
      const tw = Math.round(B.w * k);
      const th = Math.round(B.h * k);
      const items = Array.from({ length: t.count }, (_, i) => ({
        id: `x${i}`,
        transform: { scale: 1, rotation: 0, x: 0, y: 0 },
      }));
      const geo = sceneGeometry({ layout: t.layout, creative: t.creative, items, style: t.style, format: t.format });
      const polys = geo.map((c) =>
        polyToSvg(c.poly ?? [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]], 0, 0, k),
      );
      const bg =
        t.style.background === 'black' ? '#000' : t.style.background === 'color' ? t.style.color : t.style.background === 'gradient' ? (t.style.gradient?.from ?? '#888') : t.style.background === 'blur' ? '#3f3f46' : '#fff';
      return { t, polys, bg, tw, th, fmt: formatLabel(t.format), fits: t.count === n && sameFormat(t.format, this.store.format()) };
    });
  });

  startNaming() {
    this.name.set(tr('TEMPLATES_SECTION.MY_LAYOUT', { p1: String(this.store.templates().length + 1) }));
    this.naming.set(true);
    // El foco va al nombre (también con teclado), con el texto elegido para escribir encima.
    setTimeout(() => {
      const el = document.querySelector('[data-tpl-name]') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    });
  }

  save() {
    const before = new Set(this.store.templates().map((t) => t.id));
    this.store.saveTemplate(this.name());
    this.naming.set(false);
    // El foco no se pierde: va a la tarjeta de la plantilla nueva (o al botón de guardar).
    const fresh = this.store.templates().findIndex((t) => !before.has(t.id));
    setTimeout(() => {
      const cards = document.querySelectorAll<HTMLElement>('app-templates-section .tpl-main, .tpl-list .tpl-main');
      const el = (fresh >= 0 ? cards[fresh] : null) ?? (document.querySelector('.label.between .link.add') as HTMLElement | null);
      el?.focus();
    });
  }

  cancelNaming() {
    this.naming.set(false);
    setTimeout(() => (document.querySelector('.label.between .link.add') as HTMLElement | null)?.focus());
  }

  async openShare(t: Template) {
    this.copied.set(false);
    this.qr.set('');
    this.sharedName = t.name;
    this.sharing.set(t);
    const mod = (await import('qrcode')) as unknown as { default?: typeof import('qrcode') } & typeof import('qrcode');
    const QR = mod.default ?? mod;
    this.qr.set(await QR.toDataURL(templateLink(t), { margin: 1, width: 460, errorCorrectionLevel: 'L' }));
  }

  async copy() {
    const t = this.sharing();
    if (!t) return;
    try {
      await navigator.clipboard.writeText(templateLink(t));
      this.copied.set(true);
    } catch {
      /* sin portapapeles */
    }
  }

  async shareLink() {
    const t = this.sharing();
    if (!t) return;
    try {
      await navigator.share({ title: tr('TEMPLATES_SECTION.TESELA_TEMPLATE', { p1: t.name }), url: templateLink(t) });
    } catch {
      /* cancelado */
    }
  }
}

