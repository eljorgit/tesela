import { Component, inject } from '@angular/core';
import { EditorStore } from './core/editor-store';
import { Editor } from './features/editor/editor';
import { Home } from './features/home/home';
import { Toasts } from './shared/toasts';

@Component({
  selector: 'app-root',
  imports: [Home, Editor, Toasts],
  template: `
    @if (store.media().length) {
      <app-editor />
    } @else {
      <app-home />
    }
    <app-toasts />
  `,
})
export class App {
  readonly store = inject(EditorStore);

  constructor() {
    this.store.restoreSession();
  }
}
