import { TranslatePipe } from '@ngx-translate/core';
import { Component, effect, inject, input, model, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { EditorStore } from '../../../core/editor-store';
import { lang } from '../../../core/i18n';
import { MediaItem } from '../../../core/models';
import { Subject, detectAll, objectLabel } from '../../../core/smart-crop';

/** Elegir a quién (o qué) sigue el encuadre en un vídeo: se ve el fotograma con un recuadro en cada cosa encontrada. */
@Component({
  selector: 'app-subject-picker',
  imports: [TranslatePipe, Button, Dialog],
  template: `
    <p-dialog
      [header]="'COMMON.CHOOSE_WHO_TO_FOLLOW' | translate"
      [visible]="visible()"
      (visibleChange)="visible.set($event)"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="true"
      appendTo="body"
      [style]="{ width: 'min(520px, 94vw)' }"
    >
      @if (busy()) {
        <p class="muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'SUBJECT_PICKER.LOOKING_FOR_FACES_AND_OBJECTS_IN' | translate }}</p>
      } @else if (frame()) {
        <p class="muted">{{ 'SUBJECT_PICKER.TAP_WHO_YOU_WANT_TO_FOLLOW' | translate }}</p>
        <div class="frame" [style.aspect-ratio]="ratio()">
          <img [src]="frame()" alt="" />
          @for (s of subjects(); track $index) {
            <button
              class="box"
              [class.face]="s.kind === 'face'"
              [style.left.%]="s.box.x * 100"
              [style.top.%]="s.box.y * 100"
              [style.width.%]="s.box.w * 100"
              [style.height.%]="s.box.h * 100"
              (click)="pick(s)"
            >
              <span>{{ name(s) }}</span>
            </button>
          }
        </div>
        @if (!subjects().length) {
          <p class="muted">{{ 'SUBJECT_PICKER.NOBODY_WAS_FOUND_IN_THIS_FRAME' | translate }}</p>
        }
        <div class="actions">
          <p-button [label]="'SUBJECT_PICKER.EVERYONE_TOGETHER' | translate" icon="bi bi-people" severity="secondary" [outlined]="true" (onClick)="pick(null)" />
        </div>
      }
    </p-dialog>
  `,
  styles: `
    .muted {
      color: var(--muted);
      font-size: 13px;
      margin: 0 0 10px;
      line-height: 1.5;
    }
    .frame {
      position: relative;
      width: 100%;
      border-radius: 10px;
      overflow: hidden;
      background: #000;
    }
    .frame img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .box {
      position: absolute;
      border: 2px solid #fff;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.08);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.5);
      cursor: pointer;
      padding: 0;
    }
    .box.face {
      border-color: #ffd166;
    }
    .box span {
      position: absolute;
      left: -2px;
      top: -22px;
      font-size: 11px;
      background: rgba(0, 0, 0, 0.7);
      color: #fff;
      padding: 1px 6px;
      border-radius: 6px;
      white-space: nowrap;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      margin-top: 12px;
    }
    .spin {
      display: inline-block;
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
  `,
})
export class SubjectPicker {
  readonly store = inject(EditorStore);
  readonly visible = model(false);
  readonly item = input<MediaItem | null>(null);
  readonly busy = signal(false);
  readonly frame = signal('');
  readonly ratio = signal('16 / 9');
  readonly subjects = signal<Subject[]>([]);
  private at = 0;

  constructor() {
    effect(() => {
      if (this.visible()) queueMicrotask(() => this.scan());
    });
  }

  name(s: Subject) {
    if (s.kind === 'face') return objectLabel('face');
    return objectLabel(s.label);
  }

  private async scan() {
    const m = this.item();
    if (!m || m.kind !== 'video') return;
    this.busy.set(true);
    const v = m.el as HTMLVideoElement;
    this.at = v.currentTime;
    try {
      const r = await detectAll(v);
      if (r) {
        this.frame.set(r.canvas.toDataURL('image/jpeg', 0.8));
        this.ratio.set(`${r.canvas.width} / ${r.canvas.height}`);
        // Primero las caras; los objetos «persona» que coinciden con una cara sobran.
        this.subjects.set(r.subjects.sort((a, b) => (a.kind === b.kind ? b.score - a.score : a.kind === 'face' ? -1 : 1)));
      }
    } finally {
      this.busy.set(false);
    }
  }

  pick(s: Subject | null) {
    const m = this.item();
    this.visible.set(false);
    if (m) this.store.followSubject(m.id, s, this.at);
  }
}
