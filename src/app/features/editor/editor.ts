import { Component, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { AppSlider } from '../../shared/slider';
import { EditorStore, PanelTab } from '../../core/editor-store';
import { fmtTime } from '../../core/format';
import { MAX_MEDIA } from '../../core/models';
import { ExportDialog } from './export-dialog/export-dialog';
import { AudioPanel } from './panels/audio-panel';
import { CellPanel } from './panels/cell-panel';
import { LayoutPanel } from './panels/layout-panel';
import { StylePanel } from './panels/style-panel';
import { TextPanel } from './panels/text-panel';
import { Preview } from './preview/preview';
import { ReceiveDialog } from '../../shared/receive-dialog';
import { Stage } from './stage/stage';
import { StoryStrip } from './story-strip/story-strip';
import { Organizer } from './organizer/organizer';

function readCollapsed() {
  try {
    return localStorage.getItem('tesela.panelCollapsed') === 'true';
  } catch {
    return false;
  }
}

@Component({
  selector: 'app-editor',
  imports: [FormsModule, Button, AppSlider, Stage, LayoutPanel, StylePanel, TextPanel, AudioPanel, CellPanel, ExportDialog, Preview, ReceiveDialog, StoryStrip, Organizer],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor {
  readonly store = inject(EditorStore);
  readonly exportOpen = signal(false);
  readonly receiveOpen = signal(false);
  readonly fmt = fmtTime;
  readonly max = MAX_MEDIA;

  readonly tabs: { id: PanelTab; icon: string; label: string }[] = [
    { id: 'layouts', icon: 'bi-grid-1x2', label: 'Diseño' },
    { id: 'style', icon: 'bi-palette2', label: 'Fondo' },
    { id: 'text', icon: 'bi-layers', label: 'Encima' },
    { id: 'audio', icon: 'bi-music-note-beamed', label: 'Sonido' },
    { id: 'cell', icon: 'bi-bounding-box-circles', label: 'Celda' },
  ];

  /** En el móvil, el panel de abajo se puede plegar para ver el lienzo más grande. */
  readonly collapsed = signal(readCollapsed());

  toggleCollapsed(v = !this.collapsed()) {
    this.collapsed.set(v);
    try {
      localStorage.setItem('tesela.panelCollapsed', String(v));
    } catch {
      /* sin almacenamiento */
    }
  }

  setTab(t: PanelTab) {
    // Con el panel plegado, tocar una pestaña lo despliega; tocar la que ya está, lo pliega.
    if (this.collapsed()) this.toggleCollapsed(false);
    this.store.tab.set(t);
  }

  onAdd(input: HTMLInputElement) {
    const files = input.files;
    if (files?.length) this.store.addFiles(files);
    input.value = '';
  }

  onSeek(v: number) {
    this.store.seek(v);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (t?.closest('input, textarea, [contenteditable]')) return;
    if (this.store.previewing()) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.store.undo();
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault();
      this.store.redo();
    }
  }

  onWrapDown(e: PointerEvent) {
    if (e.target === e.currentTarget) this.store.selectedId.set(null);
  }

  /** Vuelve a la portada; el proyecto queda guardado en «Recientes». */
  back() {
    this.store.closeProject();
  }
}
