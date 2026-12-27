import { TranslatePipe } from '@ngx-translate/core';
import { Component, effect, input, model, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { Dialog } from 'primeng/dialog';
import { ProgressBar } from 'primeng/progressbar';
import { Offer, fmtTransfer } from '../core/transfer';

type State = 'starting' | 'waiting' | 'sending' | 'sent' | 'error';

/** Enviar lo exportado a otro dispositivo (p. ej. al móvil para subirlo a Instagram) con un QR. */
@Component({
  selector: 'app-offer-dialog',
  imports: [TranslatePipe, Button, Dialog, ProgressBar],
  template: `
    <p-dialog
      [header]="'OFFER_DIALOG.SEND_TO_ANOTHER_DEVICE' | translate"
      [(visible)]="visible"
      [modal]="true"
      [draggable]="false"
      [resizable]="false"
      [dismissableMask]="state() !== 'sending'"
      [style]="{ width: 'min(400px, 94vw)' }"
      [focusOnShow]="false"
      (onHide)="stop()"
    >
      <div class="body">
        @switch (state()) {
          @case ('starting') {
            <p class="muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'COMMON.PREPARING_THE_CONNECTION' | translate }}</p>
          }
          @case ('error') {
            <p class="error"><i class="bi bi-wifi-off"></i> {{ error() }}</p>
            <p-button [label]="'COMMON.TRY_AGAIN' | translate" icon="bi bi-arrow-clockwise" severity="secondary" [outlined]="true" (onClick)="start()" />
          }
          @default {
            @if (state() === 'waiting') {
              <p class="muted">{{ (files().length === 1 ? 'OFFER_DIALOG.SCAN_THE_CODE_WITH_THE_OTHER' : 'OFFER_DIALOG.SCAN_THE_CODE_WITH_THE_OTHER_2') | translate: { p1: files().length } }}</p>
              @if (qr()) {
                <img class="qr" [src]="qr()" [alt]="'COMMON.QR_CODE' | translate" />
              }
              <div class="link">{{ link() }}</div>
            }
            @if (state() === 'sending') {
              <p class="muted">{{ 'COMMON.SENDING_OF' | translate: { p1: idx() + 1, p2: total(), p3: pct(), p4: eta() ? ' · ' + eta() : '' } }}</p>
              <p-progressbar [value]="pct()" [showValue]="false" [attr.aria-label]="'COMMON.TRANSFER_PROGRESS' | translate" class="bar" />
            }
            @if (state() === 'sent') {
              <p class="ok"><i class="bi bi-check-circle-fill"></i> {{ (files().length > 1 ? 'OFFER_DIALOG.SENT_THEY_ARE_NOW_ON_THE' : 'OFFER_DIALOG.SENT_IT_IS_NOW_ON_THE') | translate }}</p>
              <p class="muted small">{{ 'OFFER_DIALOG.YOU_CAN_SCAN_THE_CODE_AGAIN' | translate }}</p>
              @if (qr()) {
                <img class="qr small" [src]="qr()" [alt]="'COMMON.QR_CODE' | translate" />
              }
            }
          }
        }
      </div>
    </p-dialog>
  `,
  styles: `
    .body {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      text-align: center;
    }
    .muted {
      color: var(--muted);
      line-height: 1.5;
      margin: 0;
      font-size: 14px;
    }
    .small {
      font-size: 12px;
    }
    .qr {
      width: min(240px, 70vw);
      height: auto;
      border-radius: 12px;
      background: #fff;
      padding: 8px;
    }
    .qr.small {
      width: 140px;
    }
    .link {
      font-size: 11px;
      color: var(--muted);
      word-break: break-all;
    }
    .bar {
      width: 100%;
    }
    .ok {
      margin: 0;
    }
    .error {
      color: #ff9b9b;
      margin: 0;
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
export class OfferDialog {
  readonly visible = model(false);
  readonly files = input<File[]>([]);
  readonly state = signal<State>('starting');
  readonly error = signal('');
  readonly qr = signal('');
  readonly link = signal('');
  readonly idx = signal(0);
  readonly total = signal(0);
  readonly pct = signal(0);
  readonly eta = signal('');
  private offer: Offer | null = null;

  constructor() {
    effect(() => {
      if (this.visible()) queueMicrotask(() => this.start());
    });
  }

  async start() {
    this.stop();
    this.state.set('starting');
    this.qr.set('');
    try {
      this.offer = await Offer.start(this.files(), {
        onConnected: () => {
          this.state.set('sending');
          this.pct.set(0);
          this.idx.set(0);
          this.total.set(this.files().length);
        },
        onProgress: (i, total, pct, _name, eta) => {
          this.idx.set(i);
          this.total.set(total);
          this.pct.set(pct);
          this.eta.set(fmtTransfer(eta));
        },
        onSent: () => this.state.set('sent'),
        onError: (msg) => {
          this.error.set(msg);
          this.state.set('error');
        },
      });
      const link = this.offer.link();
      this.link.set(link);
      // qrcode es CommonJS: según el empaquetado la API está en default o en el propio módulo.
      const mod = (await import('qrcode')) as unknown as { default?: typeof import('qrcode') } & typeof import('qrcode');
      const QR = mod.default ?? mod;
      this.qr.set(await QR.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: 'M' }));
      this.state.set('waiting');
    } catch (e) {
      this.error.set((e as Error).message);
      this.state.set('error');
    }
  }

  stop() {
    this.offer?.stop();
    this.offer = null;
  }
}
