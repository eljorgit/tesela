import { pct } from '../../../core/format';
import { PctPipe } from '../../../shared/pct.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { ChipSelect } from '../../../shared/chip-select';
import { Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { IS_APPLE, SHARE_ICON, shareFiles } from '../../../core/platform';
import { track } from '../../../core/stats';
import { Eta, fmtEta, homeUrl } from '../../../core/transfer';
import { tr } from '../../../core/i18n';
import { FormsModule } from '@angular/forms';
import { InputText } from 'primeng/inputtext';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { ProgressBar } from 'primeng/progressbar';
import { Select } from 'primeng/select';
import { OfferDialog } from '../../../shared/offer-dialog';
import { EditorStore } from '../../../core/editor-store';
import {
  ExportCancelled,
  Resolution,
  resolutionsFor,
  autoResolution,
  exportImage,
  exportVideo,
  maxBitrate,
} from '../../../core/exporter';
import { fmtBytes, fmtTime, n1 } from '../../../core/format';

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
  imports: [TranslatePipe, PctPipe, ChipSelect, FormsModule, InputText, Button, Dialog, ProgressBar, Select, OfferDialog],
  templateUrl: './export-dialog.html',
  styleUrl: './export-dialog.scss',
})
export class ExportDialog {
  /** Si el vídeo llevará sonido (algún vídeo con audio que suene). */
  readonly hasSound = () => this.store.media().some((m) => m.kind === 'video' && m.hasAudio && m.audioRanges.length > 0) || this.store.stickers().some((s) => !s.hidden && this.store.mediaById(s.mediaId)?.kind === 'video' && !!this.store.mediaById(s.mediaId)?.hasAudio);
  /** Nombre largo cortado por el medio, para que se vea en qué acaba («…-2.jpg»). */
  shortName(n: string) {
    // Se guarda el final con el número («…-portada-2.jpg»), que es lo que distingue unos de otros.
    return n.length > 28 ? n.slice(0, 9) + '…' + n.slice(-18) : n;
  }

  readonly store = inject(EditorStore);
  readonly visible = model(false);
  /** Al abrirse se para la reproducción: el momento para la portada es el que se estaba viendo. */
  private pauseOnOpen = effect(() => {
    if (this.visible()) untracked(() => this.store.playing() && this.store.pause());
  });
  readonly intent = input<ExportIntent>(null);
  readonly shareIcon = SHARE_ICON;
  readonly isApple = IS_APPLE;
  readonly tr = tr;

  readonly resolutions = computed(() => resolutionsFor(this.store.format()));
  readonly auto = computed(() => autoResolution(this.store.media(), this.store.format()));
  readonly resOptions = computed(() => [
    { label: tr('EXPORT_DIALOG.AUTOMATIC_MAXIMUM', { p1: `${this.auto().w}×${this.auto().h}` }), value: 'auto' },
    // El valor es el ancho (4K, 2K…), que no cambia con las diapositivas; la etiqueta sí.
    ...this.resolutions().map((r) => ({ label: r.label, value: String(r.w) })),
  ]);
  readonly resChoice = signal('auto');
  readonly fps = signal(30);
  readonly imageFormat = signal<'png' | 'jpeg'>('png');
  readonly fpsOptions = [
    { label: '30 fps', value: 30 },
    { label: '60 fps', value: 60 },
  ];
  readonly formatOptions = [
    { get label() { return tr('EXPORT_DIALOG.PNG_LOSSLESS'); }, value: 'png' },
    { get label() { return 'JPG · ' + pct(100); }, value: 'jpeg' },
  ];

  readonly busy = signal(false);
  readonly progress = signal(0);
  readonly stage = signal('');
  readonly eta = signal('');
  /** Nombre del archivo (sin extensión); se propone uno con la fecha al abrir. */
  readonly fileName = signal('');
  readonly ext = computed(() => (this.store.isVideo() ? 'mp4' : this.imageFormat() === 'png' ? 'png' : 'jpg'));
  readonly error = signal<string | null>(null);
  readonly result = signal<Result | null>(null);
  readonly canShare = signal(false);
  private abort?: AbortController;

  readonly res = computed<Resolution>(() => {
    const c = this.resChoice();
    return c === 'auto' ? this.auto() : (this.resolutions().find((r) => String(r.w) === c) ?? this.auto());
  });

  readonly bitrateLabel = computed(() => {
    const r = this.res();
    return `${(maxBitrate(r.w, r.h, this.fps()) / 1e6).toFixed(0)} Mbps`;
  });

  /** Portada del vídeo: el instante actual de la reproducción. */
  setCover(on: boolean) {
    this.store.setStory({ cover: on ? Math.round(this.store.time() * 10) / 10 : null });
  }

  /** Con qué proyecto y ajustes se hizo el resultado que se enseña («Listo»). */
  private madeWith = '';
  private settingsKey() {
    return JSON.stringify([this.imageFormat(), this.resChoice(), this.fps(), this.scope(), this.store.story().cover ?? null]);
  }
  /** Si cambian el formato, la resolución, los fps o qué se exporta, el «Listo» anterior ya no vale. */
  private readonly staleOnSettings = effect(() => {
    const k = this.settingsKey();
    untracked(() => {
      if (this.busy() || !this.madeWith) return;
      if (!this.madeWith.startsWith(k)) this.clearResults();
    });
  });
  private clearResults() {
    this.clearResult();
    this.batch().forEach((r) => URL.revokeObjectURL(r.url));
    this.batch.set([]);
    this.madeWith = '';
  }

  onShow() {
    this.error.set(null);
    // El proyecto ha cambiado desde la última exportación: se quita el «Listo» antiguo.
    if (!this.busy() && this.madeWith && this.madeWith !== this.settingsKey() + this.store.projectKey()) this.clearResults();
    if (!this.fileName()) this.fileName.set(defaultName());
    // Con varias historias, por defecto se exportan todas (se puede elegir solo esta).
    if (!this.busy() && !this.result() && !this.batch().length) this.scope.set('all');
  }

  /** Qué exportar cuando hay varias historias: solo la actual o todas. */
  readonly scope = signal<'one' | 'all'>('all');
  readonly scopeOptions = computed(() => [
    { label: this.store.isPost() ? tr('EXPORT_DIALOG.THIS_POST') : tr('EXPORT_DIALOG.THIS_STORY'), value: 'one' },
    { label: `${tr(this.store.isPost() ? 'COMMON.ALL' : 'COMMON.ALL_2')} (${this.store.stories().length})`, value: 'all' },
  ]);
  readonly batch = signal<Result[]>([]);
  /** Carrusel de vídeos con portadas: las imágenes de portada no van en el carrusel. */
  readonly hasCovers = computed(() => this.batch().some((r) => r.name.includes(`-${tr('EXPORT_DIALOG.COVER')}`)));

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
    const mine = this.abort;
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
            const label = this.store.isPost() ? 'Post' : tr('COMMON.STORY');
            const rs = await this.exportCurrent(`${base} ${i + 1}`, `${label} ${i + 1}/${n} · `);
            if (this.abort.signal.aborted) throw new ExportCancelled();
            for (const r of rs) out.push({ ...r, url: URL.createObjectURL(r.blob) });
            this.batch.set([...out]);
          }
        } finally {
          this.store.switchStory(orig);
        }
        this.canShare.set(!!navigator.canShare?.({ files: out.map((r) => new File([r.blob], r.name, { type: r.blob.type })) }));
      } else {
        const signal = this.abort.signal;
        const rs = await this.exportCurrent(base, '');
        if (signal.aborted) throw new ExportCancelled();
        if (rs.length === 1) {
          const r = rs[0];
          this.setResult(r.blob, r.name, r.info, r.warnings);
        } else {
          // Carrusel: una imagen o vídeo por diapositiva, en orden.
          const out = rs.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }));
          this.batch.set(out);
          this.canShare.set(!!navigator.canShare?.({ files: out.map((r) => new File([r.blob], r.name, { type: r.blob.type })) }));
        }
      }
      this.madeWith = this.settingsKey() + this.store.projectKey();
      track(this.store.isVideo() ? 'export-done-video' : 'export-done-image');
      if (this.store.slides() > 1) track('export-done-carousel');
      // Con el teclado, el foco va derecho a descargar (el botón de exportar ya no está).
      setTimeout(() => {
        const dl = document.querySelector<HTMLElement>('[data-track="download-all"] button, a[data-track="download-one"], a.dl[data-track="download"]');
        dl?.focus();
      }, 60);
    } catch (e) {
      if (!(e instanceof ExportCancelled)) track('export-error');
      if (!(e instanceof ExportCancelled) && !mine.signal.aborted) {
        console.error(e);
        this.error.set((e as Error).message || tr('EXPORT_DIALOG.EXPORT_FAILED'));
      }
    } finally {
      // (Si se canceló y ya se empezó otra, esta no toca la nueva.)
      if (this.abort === mine) this.busy.set(false);
    }
  }

  /** Exporta la historia que está abierta ahora. */
  private async exportCurrent(base: string, prefix: string): Promise<Omit<Result, 'url'>[]> {
    await this.store.ensureFonts();
    const n = this.store.slides();
    // En un carrusel, cada diapositiva lleva su número detrás: «viaje-1», «viaje-2»…
    const nameOf = (i: number, ext: string) => (n > 1 ? `${base}-${i + 1}.${ext}` : `${base}.${ext}`);
    const scene = this.store.scene();
    // Con lo de dentro de los marcos con hueco (fotos y vídeos, con su sonido).
    const media = this.store.renderMedia();
    if (!this.store.isVideo()) {
      this.stage.set(prefix + tr('EXPORT_DIALOG.CREATING_THE_IMAGE'));
      const fmt = this.imageFormat();
      const blobs = await exportImage(scene, media, this.res(), fmt);
      return blobs.map((blob, i) => ({
        blob,
        name: nameOf(i, fmt === 'png' ? 'png' : 'jpg'),
        info: `${this.res().w}×${this.res().h} · ${fmt.toUpperCase()} · ${fmtBytes(blob.size)}`,
        warnings: [],
      }));
    }
    const r = this.res();
    const eta = new Eta();
    let lastUi = 0;
    this.eta.set('');
    const out = await exportVideo(
      scene,
      media,
      { res: r, fps: this.fps(), duration: this.store.duration(), bitrate: maxBitrate(r.w, r.h, this.fps()), cover: this.store.story().cover ?? null },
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
    const results: Omit<Result, 'url'>[] = out.blobs.map((blob, i) => ({
      blob,
      name: nameOf(i, 'mp4'),
      info: `${out.res.w}×${out.res.h} · ${this.fps()} fps · ${out.codec.toUpperCase()} · ${fmtTime(this.store.duration())} · ${fmtBytes(blob.size)}`,
      warnings: i === 0 ? out.warnings : [],
    }));
    // Portada también como imagen, para elegirla en Instagram al publicar.
    const cover = this.store.story().cover;
    if (cover != null) {
      this.stage.set(prefix + tr('EXPORT_DIALOG.CREATING_THE_COVER'));
      this.store.seek(cover);
      await new Promise((res) => setTimeout(res, 450));
      const imgs = await exportImage(scene, media, out.res, 'jpeg', Math.min(cover, Math.max(0, this.store.duration() - 0.05)));
      imgs.forEach((blob, i) =>
        results.push({
          blob,
          name: n > 1 ? `${base}-${tr('EXPORT_DIALOG.COVER')}-${i + 1}.jpg` : `${base}-${tr('EXPORT_DIALOG.COVER')}.jpg`,
          info: `${out.res.w}×${out.res.h} · JPG · ${fmtBytes(blob.size)}`,
          warnings: [],
        }),
      );
    }
    return results;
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

  /** Compartir la web de tesela (no el collage): menú del sistema o, si no hay, copiar el enlace. */
  readonly appCopied = signal(false);
  async shareApp() {
    const url = homeUrl();
    const data = { title: 'tesela', text: tr('EXPORT_DIALOG.PHOTO_AND_VIDEO_COLLAGES_FOR_YOUR'), url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      this.appCopied.set(true);
      setTimeout(() => this.appCopied.set(false), 2500);
    } catch {
      /* sin portapapeles */
    }
  }

  /** Enviar a otro dispositivo (con un QR) lo que se acaba de exportar. */
  readonly n1 = n1;
  readonly offerOpen = signal(false);
  /** Al cerrar «Enviar a otro dispositivo», el foco vuelve al botón que lo abrió. */
  private offerFrom: HTMLElement | null = null;
  openOffer() {
    this.offerFrom = document.activeElement as HTMLElement | null;
    this.offerOpen.set(true);
  }
  private offerBack = effect(() => {
    if (this.offerOpen() || !this.offerFrom) return;
    const el = this.offerFrom;
    this.offerFrom = null;
    setTimeout(() => (el.isConnected ? el : (document.querySelector('.result-actions .p-button') as HTMLElement | null))?.focus(), 60);
  });
  readonly offerFiles = computed(() => {
    const r = this.result();
    const list = r ? [r] : this.batch();
    return list.map((x) => new File([x.blob], x.name, { type: x.blob.type }));
  });

  readonly shareError = signal('');
  async shareAll() {
    this.shareError.set('');
    const err = await shareFiles(this.batch().map((r) => new File([r.blob], r.name, { type: r.blob.type })));
    if (err) this.shareError.set(err);
  }

  cancel() {
    this.abort?.abort();
    // Se vuelve al formulario en el acto: lo que aún esté terminando por debajo (comprobar el
    // códec, una diapositiva a medias) se descarta al acabar, sin hacer esperar.
    this.busy.set(false);
    this.progress.set(0);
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
    this.shareError.set('');
    const err = await shareFiles([new File([r.blob], r.name, { type: r.blob.type })]);
    if (err) this.shareError.set(err);
  }

  close() {
    if (this.busy()) this.cancel();
    this.visible.set(false);
  }
}
