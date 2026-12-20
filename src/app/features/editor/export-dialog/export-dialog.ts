import { Component, computed, inject, input, model, signal } from '@angular/core';
import { IS_APPLE, SHARE_ICON } from '../../../core/platform';
import { Eta, fmtEta } from '../../../core/transfer';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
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

function defaultName() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `tesela ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

/** Quita lo que no vale en un nombre de archivo (y la extensión si la han escrito). */
function cleanName(s: string) {
  return s
    .replace(/\.(mp4|png|jpe?g)$/i, '')
    .replace(/[\\/:*?"<>|#&'%]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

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
  imports: [FormsModule, InputText, Button, Dialog, ProgressBar, Select, SelectButton],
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
  readonly eta = signal('');
  /** Nombre del archivo (sin extensión); se propone uno con la fecha al abrir. */
  readonly fileName = signal('');
  readonly ext = computed(() => (this.store.hasVideo() ? 'mp4' : this.imageFormat() === 'png' ? 'png' : 'jpg'));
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
    if (!this.fileName()) this.fileName.set(defaultName());
  }

  /** Qué exportar cuando hay varias historias: solo la actual o todas. */
  readonly scope = signal<'one' | 'all'>('one');
  readonly scopeOptions = computed(() => [
    { label: 'Esta historia', value: 'one' },
    { label: `Todas (${this.store.stories().length})`, value: 'all' },
  ]);
  readonly batch = signal<Result[]>([]);

  async start() {
    this.clearResult();
    this.batch().forEach((r) => URL.revokeObjectURL(r.url));
    this.batch.set([]);
    this.error.set(null);
    this.busy.set(true);
    this.progress.set(0);
    this.store.pause();
    const base = cleanName(this.fileName()) || defaultName();
    this.abort = new AbortController();
    try {
      if (this.scope() === 'all' && this.store.stories().length > 1) {
        const n = this.store.stories().length;
        const orig = this.store.current();
        const out: Result[] = [];
        try {
          for (let i = 0; i < n; i++) {
            if (this.abort.signal.aborted) throw new ExportCancelled();
            this.store.switchStory(i);
            await new Promise((r) => setTimeout(r, 50));
            const r = await this.exportCurrent(`${base} ${i + 1}`, `Historia ${i + 1}/${n} · `);
            out.push({ ...r, url: URL.createObjectURL(r.blob) });
            this.batch.set([...out]);
          }
        } finally {
          this.store.switchStory(orig);
        }
        this.canShare.set(!!navigator.canShare?.({ files: out.map((r) => new File([r.blob], r.name, { type: r.blob.type })) }));
      } else {
        const r = await this.exportCurrent(base, '');
        this.setResult(r.blob, r.name, r.info, r.warnings);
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

  /** Exporta la historia que está abierta ahora. */
  private async exportCurrent(base: string, prefix: string): Promise<Omit<Result, 'url'>> {
    const scene = this.store.scene();
    const media = this.store.media();
    if (!this.store.hasVideo()) {
      this.stage.set(prefix + 'Creando la imagen…');
      const fmt = this.imageFormat();
      const blob = await exportImage(scene, media, this.res(), fmt);
      const name = `${base}.${fmt === 'png' ? 'png' : 'jpg'}`;
      return { blob, name, info: `${this.res().w}×${this.res().h} · ${fmt.toUpperCase()} · ${fmtBytes(blob.size)}`, warnings: [] };
    }
    const r = this.res();
    const eta = new Eta();
    let lastUi = 0;
    this.eta.set('');
    const out = await exportVideo(
      scene,
      media,
      { res: r, fps: this.fps(), duration: this.store.duration(), bitrate: maxBitrate(r.w, r.h, this.fps()) },
      (p, label) => {
        // Máximo ~8 actualizaciones por segundo y tiempo restante real.
        const now = performance.now();
        if (p < 1 && now - lastUi < 120) return;
        lastUi = now;
        this.progress.set(Math.round(p * 100));
        this.stage.set(prefix + label);
        this.eta.set(p > 0 && p < 1 ? fmtEta(eta.update(p * 1000, 1000)) : '');
      },
      this.abort!.signal,
    );
    return {
      blob: out.blob,
      name: `${base}.mp4`,
      info: `${out.res.w}×${out.res.h} · ${this.fps()} fps · ${out.codec.toUpperCase()} · ${fmtTime(this.store.duration())} · ${fmtBytes(out.blob.size)}`,
      warnings: out.warnings,
    };
  }

  /** Descarga todos los archivos del lote, uno detrás de otro. */
  async downloadAll() {
    for (const r of this.batch()) {
      const a = document.createElement('a');
      a.href = r.url;
      a.download = r.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      await new Promise((res) => setTimeout(res, 400));
    }
  }

  async shareAll() {
    try {
      await navigator.share({ files: this.batch().map((r) => new File([r.blob], r.name, { type: r.blob.type })) });
    } catch {
      /* cancelado */
    }
  }

  cancel() {
    this.abort?.abort();
  }

  private setResult(blob: Blob, name: string, info: string, warnings: string[]) {
    const url = URL.createObjectURL(blob);
    this.result.set({ blob, url, name, info, warnings });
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
