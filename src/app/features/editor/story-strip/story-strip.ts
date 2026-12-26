import { TranslatePipe } from '@ngx-translate/core';
import { Component, inject } from '@angular/core';
import { EditorStore } from '../../../core/editor-store';

/** Tira con las historias del proyecto: cambiar de historia, reordenarlas y organizarlas. */
@Component({
  selector: 'app-story-strip',
  imports: [TranslatePipe],
  template: `
    <div class="strip">
      @if (store.stories().length <= 1) {
        <span class="single">{{ (store.isPost() ? 'STORY_STRIP.ONE_POST_FILES' : 'STORY_STRIP.ONE_STORY_FILES') | translate: { p1: store.media().length } }}</span>
        <button class="organize" (click)="store.openOrganizer()">
          <i class="bi bi-layout-split"></i>
          <span>{{ store.isPost() ? ('STORY_STRIP.SPLIT_INTO_SEVERAL_POSTS' | translate) : ('STORY_STRIP.SPLIT_INTO_STORIES' | translate) }}</span>
        </button>
      } @else {
      @for (s of store.storyList(); track s.index) {
        <div class="story" [class.active]="s.index === store.current()">
          <button class="thumb" [attr.aria-current]="s.index === store.current() ? 'true' : null" (click)="store.switchStory(s.index)" [attr.aria-label]="store.isPost() ? 'Post ' + (s.index + 1) : ('COMMON.STORY_3' | translate: { p1: s.index + 1 })">
            @if (s.thumb) {
              <img [src]="s.thumb" alt="" />
            }
            <span class="num">{{ s.index + 1 }}</span>
          </button>
          @if (s.index === store.current() && store.storyList().length > 1) {
            <div class="acts">
              <button data-move="-1" (click)="move(s.index, -1)" [disabled]="s.index === 0" [attr.aria-label]="'COMMON.MOVE_LEFT' | translate">
                <i class="bi bi-chevron-left"></i>
              </button>
              <button data-move="1" (click)="move(s.index, 1)" [disabled]="s.index === store.storyList().length - 1" [attr.aria-label]="'COMMON.MOVE_RIGHT' | translate">
                <i class="bi bi-chevron-right"></i>
              </button>
            </div>
          }
        </div>
      }
      <button class="organize" (click)="store.openOrganizer()">
        <i class="bi bi-grid-3x3-gap"></i>
        <span>{{ 'COMMON.ORGANIZE' | translate }}</span>
      </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      border-bottom: 1px solid var(--line);
    }
    .strip {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      overflow-x: auto;
    }
    .story {
      flex: none;
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 3px;
      border-radius: 12px;
      border: 1px solid transparent;
    }
    .story.active {
      border-color: var(--text);
      background: rgba(255, 255, 255, 0.05);
    }
    .thumb {
      position: relative;
      width: 30px;
      height: 46px;
      border-radius: 7px;
      overflow: hidden;
      padding: 0;
      border: none;
      background: #26262b;
      cursor: pointer;
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      opacity: 0.85;
    }
    .num {
      position: absolute;
      inset: auto 0 2px 0;
      text-align: center;
      font-size: 11px;
      font-weight: 700;
      color: #fff;
      text-shadow: 0 0 3px #000, 0 0 2px #000;
    }
    .acts {
      display: flex;
      flex-direction: column;
    }
    .acts button {
      background: none;
      border: none;
      color: var(--muted);
      padding: 0;
      min-width: 24px;
      min-height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .acts button:disabled {
      opacity: 0.25;
    }
    .single {
      font-size: 12px;
      color: var(--muted);
      flex: 1;
    }
    .organize {
      font: inherit;
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 10px;
      border: 1px dashed var(--line);
      background: transparent;
      color: var(--muted);
      font-size: 12px;
      cursor: pointer;
    }
  `,
})
export class StoryStrip {
  readonly store = inject(EditorStore);

  /** Mueve la historia y deja el foco en la misma flecha (o en la otra, si ya no se puede seguir). */
  move(i: number, dir: -1 | 1) {
    this.store.moveStory(i, dir);
    setTimeout(() => {
      const box = document.querySelector('app-story-strip .story.active');
      const same = box?.querySelector<HTMLButtonElement>(`[data-move="${dir}"]`);
      const other = box?.querySelector<HTMLButtonElement>(`[data-move="${-dir}"]`);
      (same && !same.disabled ? same : other)?.focus();
    });
  }
}
