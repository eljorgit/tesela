import { Component, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { MenuItem } from 'primeng/api';
import { SplitButton } from 'primeng/splitbutton';
import { SHARE_ICON, canShareFiles } from '../../core/platform';
import { ExportIntent } from './export-dialog/export-dialog';
import { Slider } from 'primeng/slider';
import { EditorStore, PanelTab } from '../../core/editor-store';
import { fmtTime } from '../../core/format';
import { MAX_MEDIA } from '../../core/models';
import { ExportDialog } from './export-dialog/export-dialog';
import { AudioPanel } from './panels/audio-panel';
import { CellPanel } from './panels/cell-panel';
import { LayoutPanel } from './panels/layout-panel';
import { StylePanel } from './panels/style-panel';
import { Preview } from './preview/preview';
import { ReceiveDialog } from '../../shared/receive-dialog';
import { Stage } from './stage/stage';

@Component({
  selector: 'app-editor',
  imports: [FormsModule, Button, Dialog, SplitButton, Slider, Stage, LayoutPanel, StylePanel, AudioPanel, CellPanel, ExportDialog, Preview, ReceiveDialog],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor {
  readonly store = inject(EditorStore);
  readonly exportOpen = signal(false);
  readonly receiveOpen = signal(false);
  readonly confirmBack = signal(false);
  readonly exportIntent = signal<ExportIntent>(null);

  /** Menú de la flechita de Exportar. */
  readonly exportMenu: MenuItem[] = [
    { label: 'Guardar en el dispositivo', icon: 'bi bi-download', command: () => this.openExport('download') },
    {
      label: 'Compartir (Instagram, WhatsApp…)',
      icon: SHARE_ICON,
      command: () => this.openExport('share'),
      visible: canShareFiles(),
    },
  ];

  openExport(intent: ExportIntent) {
    this.exportIntent.set(intent);
    this.exportOpen.set(true);
  }
  readonly fmt = fmtTime;
  readonly max = MAX_MEDIA;

  readonly tabs: { id: PanelTab; icon: string; label: string }[] = [
    { id: 'layouts', icon: 'bi-grid-1x2', label: 'Diseño' },
    { id: 'style', icon: 'bi-palette2', label: 'Fondo' },
    { id: 'audio', icon: 'bi-music-note-beamed', label: 'Sonido' },
    { id: 'cell', icon: 'bi-bounding-box-circles', label: 'Celda' },
  ];

  setTab(t: PanelTab) {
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

  back() {
    this.confirmBack.set(false);
    this.store.clearAll();
  }
}
