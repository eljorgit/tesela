import { TranslatePipe } from '@ngx-translate/core';
import { tr } from '../core/i18n';
import { importProject, isProjectBatch, isProjectFileName } from '../core/project-share';
import { Component, inject, model, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { ProgressBar } from 'primeng/progressbar';
import { EditorStore } from '../core/editor-store';
import { Receiver, fmtTransfer } from '../core/transfer';
import { track } from '../core/stats';

type State = 'starting' | 'ready' | 'connected' | 'receiving' | 'error';

/** Muestra un QR para elegir las fotos desde otro dispositivo (p. ej. el móvil). */
@Component({
  selector: 'app-receive-dialog',
  imports: [TranslatePipe, Dialog, Button, ProgressBar],
  template: `
    <p-dialog
      [header]="'COMMON.FROM_ANOTHER_DEVICE' | translate"
      [(visible)]="visible"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="state() !== 'receiving'"
      [style]="{ width: 'min(400px, 94vw)' }"
      (onShow)="start()"
      (onHide)="stop()"
    >
      <div class="body">
        @switch (state()) {
          @case ('starting') {
            <div class="center muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'COMMON.PREPARING_THE_CONNECTION' | translate }}</div>
          }
          @case ('ready') {
            <p class="muted">{{ 'RECEIVE_DIALOG.SCAN_THE_CODE_WITH_YOUR_PHONE' | translate }}</p>
            <img class="qr" [src]="qr()" [alt]="'COMMON.QR_CODE' | translate" />
            <div class="link">
              <span>{{ link() }}</span>
              <p-button icon="bi bi-copy" [text]="true" [rounded]="true" severity="secondary" (onClick)="copy()" [ariaLabel]="'COMMON.COPY_LINK' | translate" />
            </div>
            @if (copied()) {
              <div class="muted small">{{ 'COMMON.LINK_COPIED' | translate }}</div>
            }
            @if (isLocal()) {
              <div class="warn">
                {{ 'RECEIVE_DIALOG.YOU_ARE_USING_THE_SITE_ON' | translate }}
              </div>
            }
          }
          @case ('connected') {
            <div class="center"><i class="bi bi-phone"></i> {{ 'RECEIVE_DIALOG.CONNECTED_CHOOSE_THE_PHOTOS_ON_THE' | translate }}</div>
          }
          @case ('receiving') {
            <div class="muted">{{ 'COMMON.RECEIVING_OF' | translate: { p1: Math.min(fileIdx() + 1, fileTotal() - hidden()), p2: fileTotal() - hidden(), p3: pct(), p4: eta() ? ' · ' + eta() : '' } }}</div>
            <p-progressbar [value]="pct()" [showValue]="false" [attr.aria-label]="'COMMON.TRANSFER_PROGRESS' | translate" />
          }
          @case ('error') {
            <div class="error"><i class="bi bi-wifi-off"></i> {{ error() }}</div>
            <p-button [label]="'COMMON.TRY_AGAIN' | translate" icon="bi bi-arrow-clockwise" severity="secondary" [outlined]="true" (onClick)="start()" />
          }
        }
      </div>
    </p-dialog>
  `,
  styles: `
    .body {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 14px;
    }
    .muted {
      color: var(--muted);
      font-size: 13px;
      line-height: 1.5;
      margin: 0;
    }
    .small {
      font-size: 12px;
      text-align: center;
    }
    .center {
      text-align: center;
      padding: 24px 0;
    }
    .qr {
      width: 240px;
      height: 240px;
      align-self: center;
      border-radius: 12px;
      background: #fff;
      padding: 10px;
      image-rendering: pixelated;
    }
    .link {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--muted);
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 2px 2px 2px 10px;
      span {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }
    .warn {
      font-size: 12px;
      color: #ffc46b;
      line-height: 1.5;
    }
    .error {
      color: #ff9b9b;
      font-size: 14px;
      line-height: 1.5;
    }
    .spin {
      display: inline-block;
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
  `,
})
export class ReceiveDialog {
  private store = inject(EditorStore);
  readonly visible = model(false);
  readonly state = signal<State>('starting');
  readonly qr = signal('');
  readonly link = signal('');
  readonly error = signal('');
  readonly copied = signal(false);
  readonly fileIdx = signal(0);
  readonly fileTotal = signal(0);
  /** El índice de un proyecto que viaja no cuenta como archivo. */
  readonly hidden = signal(0);
  readonly Math = Math;
  readonly fileName = signal('');
  readonly pct = signal(0);
  readonly eta = signal(tr('COMMON.CALCULATING'));
  readonly isLocal = signal(/^(localhost|127\.|\[::1\])/.test(location.hostname));
  private rx: Receiver | null = null;

  async start() {
    this.stop();
    this.state.set('starting');
    this.copied.set(false);
    try {
      this.rx = await Receiver.start({
        onConnected: () => this.state.set('connected'),
        onProgress: (i, total, pct, name, eta) => {
          this.eta.set(fmtTransfer(eta));
          this.state.set('receiving');
          this.fileIdx.set(i);
          this.fileTotal.set(total);
          if (isProjectFileName(name)) this.hidden.set(1);
          this.fileName.set(name);
          this.pct.set(pct);
        },
        onFiles: async (files) => {
          track('transfer-received-files');
          this.visible.set(false);
          if (isProjectBatch(files)) {
            // Un proyecto entero: se guarda en «Recientes» y se abre.
            const p = await importProject(files);
            await this.store.openProject(p.id);
            this.store.notify(() => tr('RECEIVE_DIALOG.PROJECT_RECEIVED_FROM_THE_OTHER_DEVICE'));
            return;
          }
          const handler = this.store.receiveHandler;
          this.store.receiveHandler = null;
          if (handler) handler(files);
          else await this.store.addFiles(files);
          this.store.notify(() => tr(files.length === 1 ? 'RECEIVE_DIALOG.RECEIVED_FILE_FROM_THE_OTHER_DEVICE' : 'RECEIVE_DIALOG.RECEIVED_FILES_FROM_THE_OTHER_DEVICE', { p1: files.length }));
        },
        onError: (msg) => {
          this.error.set(msg);
          this.state.set('error');
        },
      });
      const link = this.rx.link();
      this.link.set(link);
      // qrcode es CommonJS: según el empaquetado la API está en default o en el propio módulo.
      const mod = (await import('qrcode')) as unknown as { default?: typeof import('qrcode') } & typeof import('qrcode');
      const QR = mod.default ?? mod;
      this.qr.set(await QR.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: 'M' }));
      this.state.set('ready');
    } catch (e) {
      this.error.set((e as Error).message);
      this.state.set('error');
    }
  }

  stop() {
    this.rx?.stop();
    this.rx = null;
  }

  async copy() {
    try {
      await navigator.clipboard.writeText(this.link());
      this.copied.set(true);
    } catch {
      /* sin portapapeles */
    }
  }
}
