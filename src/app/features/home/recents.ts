import { TranslatePipe } from '@ngx-translate/core';
import { Component, inject, signal, ElementRef } from '@angular/core';
import { EditorStore } from '../../core/editor-store';
import { fmtBytes } from '../../core/format';
import { lang, tr } from '../../core/i18n';
import { ProjectSummary } from '../../core/persistence';

/** Historial: proyectos guardados en este navegador, para volver a abrirlos. */
@Component({
  selector: 'app-recents',
  imports: [TranslatePipe],
  template: `
    @if (store.projects().length) {
      <section class="recents">
        <div class="head">
          @if (store.storage(); as s) {
            <span class="use">{{ 'RECENTS.USED_IN_THIS_BROWSER' | translate: { p1: bytes(s.used) } }}</span>
          }
        </div>
        <div class="list">
          @for (p of store.projects(); track p.id) {
            <div class="item">
              <button class="open" (click)="store.openProject(p.id)" [attr.aria-label]="'RECENTS.OPEN' | translate: { p1: title(p) }">
                <span class="thumb" [class.story]="p.kind !== 'post'">
                  @if (p.thumb) {
                    <img [src]="p.thumb" alt="" />
                  } @else {
                    <i class="bi bi-images"></i>
                  }
                </span>
              </button>
              <div class="meta">
                @if (editing() === p.id) {
                  <input
                    #n
                    class="name-input"
                    [value]="p.name"
                    [attr.placeholder]="date(p.updatedAt)"
                    maxlength="60"
                    (keydown.enter)="saveName(p.id, n.value)"
                    (keydown.escape)="$event.stopPropagation(); $event.preventDefault(); cancelEdit(p.id)"
                    (blur)="saveName(p.id, n.value)"
                    autofocus
                  />
                } @else {
                  <span class="name">{{ title(p) }}</span>
                }
                <span class="sub">{{ summary(p) }}</span>
                <span class="actions">
                  @if (confirm() === p.id) {
                    <button class="danger" [attr.data-confirm]="p.id" (click)="remove(p.id)" [attr.aria-label]="'RECENTS.DELETE' | translate: { p1: title(p) }">{{ 'COMMON.DELETE' | translate }}</button>
                    <button (click)="cancelDelete(p.id)">{{ 'COMMON.CANCEL' | translate }}</button>
                  } @else {
                    <button (click)="startEdit(p.id)" [attr.data-rename]="p.id" [attr.aria-label]="'RECENTS.RENAME' | translate: { p1: title(p) }"><i class="bi bi-pencil"></i></button>
                    <button (click)="askDelete(p.id)" [attr.data-del]="p.id" [attr.aria-label]="'RECENTS.DELETE' | translate: { p1: title(p) }"><i class="bi bi-trash3"></i></button>
                  }
                </span>
              </div>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .recents {
      width: 100%;
      text-align: left;
    }
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }
    h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }
    .use {
      font-size: 11px;
      color: var(--muted);
    }
    .list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
      gap: 14px;
      justify-items: center;
    }
    .item {
      flex: 0 0 auto;
      width: 128px;
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 6px;
      scroll-snap-align: start;
    }
    .open {
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
    }
    .thumb {
      display: grid;
      place-items: center;
      width: 128px;
      height: 160px;
      border-radius: 12px;
      overflow: hidden;
      background: var(--surface);
      border: 1px solid var(--line);
      color: var(--muted);
      font-size: 22px;
    }
    .thumb.story {
      width: 90px;
      margin: 0 auto;
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #000;
      display: block;
    }
    .meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .name {
      font-size: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sub {
      font-size: 11px;
      color: var(--muted);
    }
    .name-input {
      width: 100%;
      font: inherit;
      font-size: 13px;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 3px 6px;
    }
    .actions {
      display: flex;
      justify-content: center;
      gap: 4px;
      margin-top: 2px;
    }
    .actions button {
      border: 1px solid var(--line);
      background: transparent;
      color: var(--muted);
      border-radius: 8px;
      padding: 2px 8px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .actions button.danger {
      color: #fca5a5;
      border-color: #7f1d1d;
    }
  `,
})
export class Recents {
  readonly store = inject(EditorStore);
  readonly editing = signal<string | null>(null);
  readonly confirm = signal<string | null>(null);
  private fmt(l: string) {
    return new Intl.DateTimeFormat(l, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  readonly bytes = fmtBytes;

  date(t: number) {
    return this.fmt(lang()).format(new Date(t));
  }

  title(p: ProjectSummary) {
    return p.name || this.date(p.updatedAt);
  }

  summary(p: ProjectSummary) {
    const unit =
      p.kind === 'post' ? (p.units === 1 ? 'post' : 'posts') : p.units === 1 ? tr('COMMON.STORY_2') : tr('COMMON.STORIES');
    return `${p.units} ${unit} · ${tr(p.files === 1 ? 'COMMON.FILE' : 'COMMON.FILES', { p1: p.files })}${p.bytes ? ' · ' + fmtBytes(p.bytes) : ''}`;
  }

  private readonly host = inject(ElementRef<HTMLElement>);
  /** Al pulsar «Cambiar el nombre», el cursor va directo al campo (también con teclado). */
  startEdit(id: string) {
    this.editing.set(id);
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector('.name-input') as HTMLInputElement | null;
      el?.focus();
      el?.select();
    });
  }

  saveName(id: string, name: string) {
    if (this.editing() !== id) return;
    this.editing.set(null);
    this.store.renameProject(id, name);
    this.focusRename(id);
  }

  /** Escape solo cancela el cambio de nombre (no cierra Recientes). */
  cancelEdit(id: string) {
    this.editing.set(null);
    this.focusRename(id);
  }

  /** El foco vuelve al botón del lápiz de ese proyecto, para seguir por donde se iba. */
  private focusRename(id: string) {
    setTimeout(() => (this.host.nativeElement.querySelector(`[data-rename="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus());
  }

  /** Al pedir borrar, el foco pasa a «Borrar» (y al cancelar, vuelve a la papelera). */
  askDelete(id: string) {
    this.confirm.set(id);
    setTimeout(() => (this.host.nativeElement.querySelector(`[data-confirm="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus());
  }

  cancelDelete(id: string) {
    this.confirm.set(null);
    setTimeout(() => (this.host.nativeElement.querySelector(`[data-del="${CSS.escape(id)}"]`) as HTMLElement | null)?.focus());
  }

  async remove(id: string) {
    // Tras borrar, el foco va a la papelera del proyecto de al lado (o al de antes).
    const all = [...this.host.nativeElement.querySelectorAll('[data-del], [data-confirm]')].map((e) => (e as HTMLElement).dataset['del'] ?? (e as HTMLElement).dataset['confirm']);
    const i = all.indexOf(id);
    const next = all[i + 1] ?? all[i - 1];
    this.confirm.set(null);
    await this.store.deleteProject(id);
    setTimeout(() => {
      const el = next ? (this.host.nativeElement.querySelector(`[data-del="${CSS.escape(next)}"]`) as HTMLElement | null) : null;
      if (el) el.focus();
      else (document.querySelector('[data-track="open-recent"] button, [data-track="start-choose-files"] button') as HTMLElement | null)?.focus();
    }, 50);
  }
}
