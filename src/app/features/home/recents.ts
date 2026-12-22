import { Component, inject, signal, ElementRef } from '@angular/core';
import { EditorStore } from '../../core/editor-store';
import { fmtBytes } from '../../core/format';
import { lang } from '../../core/i18n';
import { ProjectSummary } from '../../core/persistence';

/** Historial: proyectos guardados en este navegador, para volver a abrirlos. */
@Component({
  selector: 'app-recents',
  template: `
    @if (store.projects().length) {
      <section class="recents">
        <div class="head">
          @if (store.storage(); as s) {
            <span class="use">{{ bytes(s.used) }} usados en este navegador</span>
          }
        </div>
        <div class="list">
          @for (p of store.projects(); track p.id) {
            <div class="item">
              <button class="open" (click)="store.openProject(p.id)" [attr.aria-label]="'Abrir ' + title(p)">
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
                  <span class="name" data-no-tr>{{ title(p) }}</span>
                }
                <span class="sub">{{ summary(p) }}</span>
                <span class="actions">
                  @if (confirm() === p.id) {
                    <button class="danger" (click)="remove(p.id)">Borrar</button>
                    <button (click)="confirm.set(null)">Cancelar</button>
                  } @else {
                    <button (click)="startEdit(p.id)" [attr.data-rename]="p.id" aria-label="Cambiar el nombre"><i class="bi bi-pencil"></i></button>
                    <button (click)="confirm.set(p.id)" aria-label="Borrar"><i class="bi bi-trash3"></i></button>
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
      p.kind === 'post' ? (p.units === 1 ? 'post' : 'posts') : p.units === 1 ? 'historia' : 'historias';
    return `${p.units} ${unit} · ${p.files} ${p.files === 1 ? 'archivo' : 'archivos'}${p.bytes ? ' · ' + fmtBytes(p.bytes) : ''}`;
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

  remove(id: string) {
    this.confirm.set(null);
    this.store.deleteProject(id);
  }
}
