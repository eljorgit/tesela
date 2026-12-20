import { Component, computed, inject, input, model, signal } from '@angular/core';
import { IS_APPLE, SHARE_ICON } from '../../../core/platform';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { ProgressBar } from 'primeng/progressbar';
import { Select } from 'primeng/select';
import { SelectButton } from 'primeng/selectbutton';
import { EditorStore } from '../../../core/editor-store';
import {
  ExportCancelled,
  RESOLUTIONS,
  Resolution,
  autoResolution,
  exportImage,
  exportVideo,
  maxBitrate,
} from '../../../core/exporter';
import { fmtBytes, fmtTime } from '../../../core/format';

/** Qué hacer al terminar: guardar el archivo, abrir el menú de compartir, o dejar elegir. */
export type ExportIntent = 'download' | 'share' | null;

interface Result {
  blob: Blob;
  url: string;
  name: string;
  info: string;
  warnings: string[];
}

@Component({
  selector: 'app-export-dialog',
  imports: [FormsModule, Button, Dialog, ProgressBar, Select, SelectButton],
  templateUrl: './export-dialog.html',
  styleUrl: './export-dialog.scss',
})
export class ExportDialog {
  readonly store = inject(EditorStore);
  readonly visible = model(false);
  readonly intent = input<ExportIntent>(null);
  readonly shareIcon = SHARE_ICON;
  readonly isApple = IS_APPLE;

  readonly auto = computed(() => autoResolution(this.store.media()));
  readonly resOptions = computed(() => [
    { label: `Automática (máxima) · ${this.auto().w}×${this.auto().h}`, value: 'auto' },
    ...RESOLUTIONS.map((r) => ({ label: r.label, value: r.label })),
  ]);
  readonly resChoice = signal('auto');
  readonly fps = signal(30);
  readonly imageFormat = signal<'png' | 'jpeg'>('png');
  readonly fpsOptions = [
    { label: '30 fps', value: 30 },
    { label: '60 fps', value: 60 },
  ];
  readonly formatOptions = [
    { label: 'PNG · sin pérdida', value: 'png' },
    { label: 'JPG · 100%', value: 'jpeg' },
  ];

  readonly busy = signal(false);
  readonly progress = signal(0);
  readonly stage = signal('');
  readonly error = signal<string | null>(null);
  readonly result = signal<Result | null>(null);
  readonly canShare = signal(false);
  private abort?: AbortController;

  readonly res = computed<Resolution>(() => {
    const c = this.resChoice();
    return c === 'auto' ? this.auto() : (RESOLUTIONS.find((r) => r.label === c) ?? this.auto());
  });

  readonly bitrateLabel = computed(() => {
    const r = this.res();
    return `${(maxBitrate(r.w, r.h, this.fps()) / 1e6).toFixed(0)} Mbps`;
  });

  onShow() {
    this.error.set(null);
  }

  async start() {
    this.clearResult();
    this.error.set(null);
    this.busy.set(true);
    this.progress.set(0);
    this.store.pause();
    const scene = this.store.scene();
    const media = this.store.media();
    const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
    try {
      if (!this.store.hasVideo()) {
        this.stage.set('Creando la imagen…');
        const fmt = this.imageFormat();
        const blob = await exportImage(scene, media, this.res(), fmt);
        this.setResult(blob, `tesela-${stamp}.${fmt === 'png' ? 'png' : 'jpg'}`, `${this.res().w}×${this.res().h} · ${fmt.toUpperCase()}`, []);
      } else {
        this.abort = new AbortController();
        const r = this.res();
        const out = await exportVideo(
          scene,
          media,
          {
            res: r,
            fps: this.fps(),
            duration: this.store.duration(),
            loop: this.store.story().loopVideos,
            bitrate: maxBitrate(r.w, r.h, this.fps()),
          },
          (p, label) => {
            this.progress.set(Math.round(p * 100));
            this.stage.set(label);
          },
          this.abort.signal,
        );
        this.setResult(
          out.blob,
          `tesela-${stamp}.mp4`,
          `${out.res.w}×${out.res.h} · ${this.fps()} fps · ${out.codec.toUpperCase()} · ${fmtTime(this.store.duration())}`,
          out.warnings,
        );
      }
    } catch (e) {
      if (!(e instanceof ExportCancelled)) {
        console.error(e);
        this.error.set((e as Error).message || 'Error al exportar');
      }
    } finally {
      this.busy.set(false);
    }
  }

  cancel() {
    this.abort?.abort();
  }

  private setResult(blob: Blob, name: string, info: string, warnings: string[]) {
    const url = URL.createObjectURL(blob);
    this.result.set({ blob, url, name, info: `${info} · ${fmtBytes(blob.size)}`, warnings });
    if (this.intent() === 'download') {
      // Guardar directamente, sin pulsar otro botón.
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    try {
      const file = new File([blob], name, { type: blob.type });
      this.canShare.set(!!navigator.canShare?.({ files: [file] }));
    } catch {
      this.canShare.set(false);
    }
  }

  private clearResult() {
    const r = this.result();
    if (r) URL.revokeObjectURL(r.url);
    this.result.set(null);
  }

  async share() {
    const r = this.result();
    if (!r) return;
    try {
      await navigator.share({ files: [new File([r.blob], r.name, { type: r.blob.type })] });
    } catch {
      /* cancelado */
    }
  }

  close() {
    if (this.busy()) this.cancel();
    this.visible.set(false);
  }
}
