import { PctPipe } from '../../shared/pct.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { tr } from '../../core/i18n';
import { openPicker } from '../../core/pick';
import { Component, HostListener, inject, signal, ElementRef, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { AppSlider } from '../../shared/slider';
import { EditorStore, PanelTab } from '../../core/editor-store';
import { fmtTime, n1 } from '../../core/format';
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
  imports: [TranslatePipe, PctPipe, FormsModule, Button, AppSlider, Stage, LayoutPanel, StylePanel, TextPanel, AudioPanel, CellPanel, ExportDialog, Preview, ReceiveDialog, StoryStrip, Organizer],
  templateUrl: './editor.html',
  styleUrl: './editor.scss',
})
export class Editor {
  readonly secText = (v: number) => `${n1(v ?? 0)} s`;

  // Al elegir otra foto, capa o texto (o cambiar de pestaña), el panel empieza arriba:
  // así se ve qué hay elegido y sus primeros ajustes.
  private readonly scrollTop = effect(() => {
    this.store.tab();
    this.store.selectedId();
    this.store.selectedStickerId();
    this.store.selectedTextId();
    const text = this.store.selectedTextId();
    this.store.revealText();
    untracked(() =>
      setTimeout(() => {
        const panel = this.host?.nativeElement.querySelector('.panel') as HTMLElement | null;
        panel?.scrollTo({ top: 0 });
        // Con un texto elegido, su campo para escribir tiene que quedar a la vista (en el móvil, debajo de las capas).
        if (text) (panel?.querySelector('.text-input') as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
      }),
    );
  });
  readonly pick = openPicker;
  /** Ancho del panel lateral en escritorio, como fracción de la pantalla (se recuerda). */
  private readonly host = inject(ElementRef<HTMLElement>);
  readonly sideFrac = signal(readFrac());
  readonly Math = Math;
  /** Teclado en el separador: ← y → cambian el ancho del panel; Inicio lo deja como al principio. */
  resizeKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.03;
    if (e.key === 'ArrowLeft') this.setSideFrac(this.sideFrac() + step);
    else if (e.key === 'ArrowRight') this.setSideFrac(this.sideFrac() - step);
    else if (e.key === 'Home') this.setSideFrac(0.3);
    else return;
    e.preventDefault();
  }

  setSideFrac(f: number) {
    const v = Math.max(0.22, Math.min(0.72, f));
    this.sideFrac.set(v);
    try {
      localStorage.setItem('tesela.sideFrac', String(v));
    } catch {
      /* sin almacenamiento */
    }
  }

  resizeDown(e: PointerEvent) {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => this.setSideFrac((window.innerWidth - ev.clientX) / window.innerWidth);
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  readonly store = inject(EditorStore);
  readonly exportOpen = signal(false);
  readonly remoteAdd = () => this.store.receiveInto(null);
  readonly fmt = fmtTime;
  get max() {
    return this.store.maxMedia();
  }

  readonly tabs: { id: PanelTab; icon: string; label: string }[] = [
    { id: 'layouts', icon: 'bi-grid-1x2', get label() { return tr('COMMON.LAYOUT'); } },
    { id: 'style', icon: 'bi-palette2', get label() { return tr('COMMON.BACKGROUND'); } },
    { id: 'text', icon: 'bi-layers', get label() { return tr('EDITOR.ON_TOP'); } },
    { id: 'audio', icon: 'bi-music-note-beamed', get label() { return tr('COMMON.SOUND'); } },
    { id: 'cell', icon: 'bi-bounding-box-circles', get label() { return tr('EDITOR.SELECTION'); } },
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
    const changed = this.store.tab() !== t;
    this.store.tab.set(t);
    // Otra pestaña empieza arriba (no con el scroll que tenía la anterior).
    if (changed) setTimeout(() => this.host.nativeElement.querySelector('.panel')?.scrollTo({ top: 0 }));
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
    // Flechas con una capa o un texto elegidos (y el foco fuera de los controles): se mueve un poco.
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.startsWith('Arrow') && !t?.closest('button, a, select, [role=slider], [role=radio], [role=tab], [role=option], [role=application], [role=separator], [tabindex]')) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key] as [number, number] | undefined;
      const sid = this.store.selectedStickerId();
      const tid = this.store.selectedTextId();
      if (d && (sid || tid)) {
        e.preventDefault();
        const k = (e.shiftKey ? 0.05 : 0.01);
        const c = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));
        if (sid) {
          const s = this.store.stickers().find((x) => x.id === sid);
          if (s) this.store.updateSticker(sid, { x: c(s.x + (d[0] * k) / this.store.slides()), y: c(s.y + d[1] * k) });
        } else if (tid) {
          const tx = this.store.texts().find((x) => x.id === tid);
          if (tx) this.store.updateText(tid, { x: c(tx.x + (d[0] * k) / this.store.slides()), y: c(tx.y + d[1] * k) });
        }
        return;
      }
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    const local = this.store.localUndo;
    if (k === 'z' && !e.shiftKey) {
      e.preventDefault();
      if (local) local.undo();
      else this.store.undo();
    } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
      e.preventDefault();
      if (local) local.redo();
      else this.store.redo();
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

function readFrac(): number {
  try {
    const v = parseFloat(localStorage.getItem('tesela.sideFrac') ?? '');
    return v >= 0.22 && v <= 0.72 ? v : 0.3;
  } catch {
    return 0.3;
  }
}
