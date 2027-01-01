import { isProjectFileName } from '../../core/project-share';
import { TranslatePipe } from '@ngx-translate/core';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { ProgressBar } from 'primeng/progressbar';
import { fmtBytes } from '../../core/format';
import { SHARE_ICON, shareFiles } from '../../core/platform';
import { Fetcher, fetchTarget, fmtTransfer, homeUrl } from '../../core/transfer';
import { track } from '../../core/stats';

type State = 'connecting' | 'receiving' | 'done' | 'error';

interface Got {
  file: File;
  url: string;
}

/** Pantalla del móvil tras escanear el QR de «Enviar a otro dispositivo»: recibe lo exportado. */
@Component({
  selector: 'app-fetch',
  imports: [TranslatePipe, Button, ProgressBar],
  template: `
    <div class="wrap">
      <a class="logo" [href]="home" [attr.aria-label]="'COMMON.GO_TO_THE_TESELA_HOME_SCREEN' | translate">
        <span></span><span></span><span></span><span></span>
      </a>
      <h1>{{ 'FETCH.RECEIVE_FROM_TESELA' | translate }}</h1>

      @switch (state()) {
        @case ('connecting') {
          <p class="muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'COMMON.CONNECTING_TO_THE_OTHER_DEVICE' | translate }}</p>
        }
        @case ('receiving') {
          <p class="muted">{{ 'COMMON.RECEIVING_OF' | translate: { p1: Math.min(idx() + 1, total() - hidden()), p2: total() - hidden(), p3: pct(), p4: eta() ? ' · ' + eta() : '' } }}</p>
          <p-progressbar [value]="pct()" [showValue]="false" [attr.aria-label]="'COMMON.TRANSFER_PROGRESS' | translate" class="bar" />
          <p class="muted small">{{ 'FETCH.DO_NOT_CLOSE_THIS_SCREEN_UNTIL' | translate }}</p>
        }
        @case ('done') {
          <p class="ok"><i class="bi bi-check-circle-fill"></i> {{ files().length === 1 ? ('FETCH.RECEIVED' | translate) : ('FETCH.FILES_RECEIVED' | translate: { p1: files().length }) }}</p>
          <div class="list">
            @for (f of files(); track f.url) {
              <div class="row">
                @if (f.file.type.startsWith('image/')) {
                  <img [src]="f.url" alt="" />
                } @else {
                  <video [src]="f.url" muted playsinline preload="metadata"></video>
                }
                <span class="name"><span class="fname">{{ f.file.name }}</span><small>{{ size(f.file.size) }}</small></span>
                @if (canShare() && files().length > 1) {
                  <button class="dl" (click)="share([f.file])" [attr.aria-label]="'COMMON.SHARE' | translate"><i [class]="shareIcon"></i></button>
                }
                <a class="dl" [href]="f.url" [download]="f.file.name" [attr.aria-label]="'COMMON.DOWNLOAD' | translate"><i class="bi bi-download"></i></a>
              </div>
            }
          </div>
          @if (canShare()) {
            <p-button [label]="files().length === 1 ? ('COMMON.SHARE' | translate) : ('COMMON.SHARE_ALL' | translate)" [icon]="shareIcon" size="large" (onClick)="share()" />
            @if (shareError()) {
              <p class="share-err">{{ shareError() }}</p>
            }
            <p class="muted small">{{ (files().length > 1 ? 'FETCH.FROM_SHARE_YOU_CAN_OPEN_THEM' : 'FETCH.FROM_SHARE_YOU_CAN_OPEN_IT') | translate }}</p>
          }
          <p-button
            [label]="files().length === 1 ? ('COMMON.DOWNLOAD' | translate) : ('COMMON.DOWNLOAD_ALL' | translate)"
            icon="bi bi-download"
            [severity]="canShare() ? 'secondary' : 'primary'"
            [outlined]="canShare()"
            (onClick)="downloadAll()"
          />
        }
        @case ('error') {
          <p class="error"><i class="bi bi-wifi-off"></i> {{ error() }}</p>
          <p-button [label]="'COMMON.TRY_AGAIN' | translate" icon="bi bi-arrow-clockwise" severity="secondary" [outlined]="true" (onClick)="connect()" />
        }
      }
      <a class="go-home" [href]="home"><i class="bi bi-house"></i> {{ 'COMMON.CREATE_A_STORY_ON_THIS_DEVICE' | translate }}</a>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      min-height: 100dvh;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      text-align: center;
      max-width: 380px;
      width: 100%;
    }
    h1 {
      margin: 0;
      font-size: 26px;
      letter-spacing: -0.03em;
    }
    .logo {
      display: grid;
      grid-template-columns: 22px 14px;
      grid-template-rows: 14px 22px;
      gap: 4px;
      padding: 6px;
    }
    .logo span {
      background: var(--text);
      border-radius: 4px;
    }
    .logo span:nth-child(2),
    .logo span:nth-child(3) {
      opacity: 0.45;
    }
    .muted {
      color: var(--muted);
      line-height: 1.5;
      margin: 0;
    }
    .small {
      font-size: 12px;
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
    .list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: left;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: 12px;
    }
    .row img,
    .row video {
      width: 44px;
      height: 56px;
      object-fit: cover;
      border-radius: 8px;
      background: #000;
      flex: none;
    }
    .name {
      flex: 1;
      min-width: 0;
      font-size: 13px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      display: flex;
      flex-direction: column;
    }
    /* El nombre se corta con «…» (en un flex el corte se hace en un hijo, no en el propio flex) */
    .name .fname {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .name small {
      color: var(--muted);
    }
    .dl {
      color: var(--text);
      font-size: 18px;
      padding: 6px 10px;
      background: none;
      border: 0;
      cursor: pointer;
    }
    .share-err {
      color: #fca5a5;
      font-size: 13px;
      margin: 8px 0 0;
      text-align: center;
    }
    .go-home {
      margin-top: 14px;
      font-size: 13px;
      color: var(--muted);
      text-decoration: none;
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
export class Fetch implements OnInit, OnDestroy {
  readonly state = signal<State>('connecting');
  readonly error = signal('');
  readonly idx = signal(0);
  readonly total = signal(0);
  /** El índice de un proyecto que viaja no cuenta como archivo. */
  readonly hidden = signal(0);
  readonly Math = Math;
  readonly pct = signal(0);
  readonly eta = signal('');
  readonly files = signal<Got[]>([]);
  readonly canShare = signal(false);
  readonly home = homeUrl();
  readonly shareIcon = SHARE_ICON;
  readonly size = fmtBytes;
  private fetcher: Fetcher | null = null;
  private target = fetchTarget() ?? '';

  ngOnInit() {
    this.connect();
  }

  ngOnDestroy() {
    this.fetcher?.stop();
    this.files().forEach((f) => URL.revokeObjectURL(f.url));
  }

  async connect() {
    this.fetcher?.stop();
    this.state.set('connecting');
    try {
      this.fetcher = await Fetcher.connect(this.target, {
        onConnected: () => undefined,
        onProgress: (i, total, pct, name, eta) => {
          if (isProjectFileName(name)) this.hidden.set(1);
          this.state.set('receiving');
          this.idx.set(i);
          this.total.set(total);
          this.pct.set(pct);
          this.eta.set(fmtTransfer(eta));
        },
        onFiles: (files) => {
          track('transfer-received-export');
          this.files.set(files.map((file) => ({ file, url: URL.createObjectURL(file) })));
          try {
            this.canShare.set(!!navigator.canShare?.({ files }));
          } catch {
            this.canShare.set(false);
          }
          this.state.set('done');
          this.fetcher?.stop();
        },
        onError: (msg) => {
          if (this.state() === 'done') return;
          this.error.set(msg);
          this.state.set('error');
        },
      });
    } catch (e) {
      this.error.set((e as Error).message);
      this.state.set('error');
    }
  }

  readonly shareError = signal('');
  async share(files = this.files().map((f) => f.file)) {
    this.shareError.set('');
    const err = await shareFiles(files);
    if (err) this.shareError.set(err);
  }

  async downloadAll() {
    for (const f of this.files()) {
      const a = document.createElement('a');
      a.href = f.url;
      a.download = f.file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      await new Promise((r) => setTimeout(r, 400));
    }
  }
}
