import { TranslatePipe } from '@ngx-translate/core';
import { openPicker } from '../../core/pick';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { ProgressBar } from 'primeng/progressbar';
import { Sender, fmtTransfer, homeUrl, sendTarget } from '../../core/transfer';
import { ProjectSummary, listProjects } from '../../core/persistence';
import { isProjectBatch, packProject } from '../../core/project-share';
import { lang, tr } from '../../core/i18n';
import { track } from '../../core/stats';

type State = 'connecting' | 'ready' | 'sending' | 'done' | 'error';

/** Pantalla del móvil tras escanear el QR: elige fotos y vídeos y los envía al otro dispositivo. */
@Component({
  selector: 'app-send',
  imports: [TranslatePipe, Button, ProgressBar],
  template: `
    <div class="wrap">
      <a class="logo" [href]="home" [title]="'SEND.GO_TO_TESELA' | translate" [attr.aria-label]="'COMMON.GO_TO_THE_TESELA_HOME_SCREEN' | translate">
        <span></span><span></span><span></span><span></span>
      </a>
      <h1>{{ 'SEND.SEND_TO_TESELA' | translate }}</h1>

      @switch (state()) {
        @case ('connecting') {
          <p class="muted"><i class="bi bi-arrow-repeat spin"></i> {{ 'COMMON.CONNECTING_TO_THE_OTHER_DEVICE' | translate }}</p>
        }
        @case ('ready') {
          <p class="muted">{{ 'SEND.CONNECTED_CHOOSE_PHOTOS_AND_VIDEOS_OR' | translate }}</p>
          <p-button [label]="'SEND.CHOOSE_AND_SEND' | translate" icon="bi bi-send" size="large" (onClick)="pick(input)" />
          @if (projects().length) {
            <p-button [label]="'SEND.SEND_A_PROJECT' | translate" icon="bi bi-collection" severity="secondary" [outlined]="true" (onClick)="showProjects.set(!showProjects())" />
          }
          @if (showProjects()) {
            <div class="projects">
              @for (p of projects(); track p.id) {
                <button class="proj" (click)="sendProject(p.id)">
                  <img [src]="p.thumb" alt="" />
                  <span class="pname">{{ p.name || date(p.updatedAt) }}</span>
                  <span class="pmeta">{{ (p.files === 1 ? 'COMMON.FILE' : 'COMMON.FILES') | translate: { p1: p.files } }}</span>
                </button>
              }
            </div>
          }
        }
        @case ('sending') {
          <p class="muted">{{ 'COMMON.SENDING_OF' | translate: { p1: Math.min(idx() + 1, total() - hidden()), p2: total() - hidden(), p3: pct(), p4: eta() ? ' · ' + eta() : '' } }}</p>
          <p-progressbar [value]="pct()" [showValue]="false" [attr.aria-label]="'COMMON.TRANSFER_PROGRESS' | translate" class="bar" />
          <p class="muted small">{{ 'SEND.KEEP_THIS_SCREEN_OPEN_UNTIL_IT' | translate }}</p>
        }
        @case ('done') {
          <p class="ok"><i class="bi bi-check-circle-fill"></i> {{ 'SEND.SENT_YOU_CAN_CONTINUE_ON_THE' | translate }}</p>
          <p-button [label]="'SEND.SEND_MORE' | translate" icon="bi bi-plus-lg" severity="secondary" [outlined]="true" (onClick)="pick(input)" />
          @if (projects().length) {
            <p-button [label]="'SEND.SEND_A_PROJECT' | translate" icon="bi bi-collection" severity="secondary" [text]="true" (onClick)="state.set('ready'); showProjects.set(true)" />
          }
        }
        @case ('error') {
          <p class="error"><i class="bi bi-wifi-off"></i> {{ error() }}</p>
          @if (pending().length) {
            <p class="muted small">{{ (resumeAt() === 1 ? 'SEND.ONE_OF_HAS_ALREADY_ARRIVED' : 'SEND.OF_HAVE_ALREADY_ARRIVED_YOUR_SELECTION') | translate: { p1: Math.min(resumeAt(), pending().length - hidden()), p2: pending().length - hidden() } }}</p>
            <p-button [label]="'SEND.CONTINUE_SENDING' | translate" icon="bi bi-play-fill" size="large" (onClick)="resume()" />
            <p-button [label]="'SEND.DISCARD' | translate" icon="bi bi-x-lg" severity="secondary" [text]="true" (onClick)="discard()" />
          } @else {
            <p-button [label]="'COMMON.TRY_AGAIN' | translate" icon="bi bi-arrow-clockwise" severity="secondary" [outlined]="true" (onClick)="connect()" />
          }
        }
      }
      <a class="go-home" [href]="home"><i class="bi bi-house"></i> {{ 'COMMON.CREATE_A_STORY_ON_THIS_DEVICE' | translate }}</a>
      <input #input type="file" accept="image/*,video/*" multiple hidden (change)="send(input)" />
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
      gap: 16px;
      text-align: center;
      max-width: 360px;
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
    }
    .logo {
      cursor: pointer;
      padding: 6px;
      border-radius: 8px;
    }
    .go-home {
      margin-top: 18px;
      font-size: 13px;
      color: var(--muted);
      text-decoration: none;
    }
    .go-home:hover {
      color: var(--text);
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
    .projects {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
      gap: 10px;
      width: 100%;
      max-height: 46vh;
      overflow-y: auto;
    }
    .proj {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px;
      border: 1px solid var(--line, #27272a);
      border-radius: 12px;
      background: transparent;
      color: var(--text);
      cursor: pointer;
      font: inherit;
      text-align: left;
    }
    .proj img {
      width: 100%;
      aspect-ratio: 9 / 16;
      object-fit: cover;
      border-radius: 8px;
      background: #18181b;
    }
    /* Hasta dos líneas: en inglés la fecha con «PM» no cabe en una */
    .pname {
      font-size: 12px;
      font-weight: 600;
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow-wrap: anywhere;
    }
    .pmeta {
      font-size: 11px;
      color: var(--muted);
    }
    .ok {
      margin: 0;
    }
    .error {
      color: #ff9b9b;
      line-height: 1.5;
      margin: 0;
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
export class Send implements OnInit, OnDestroy {
  readonly pick = openPicker;
  readonly state = signal<State>('connecting');
  readonly error = signal('');
  readonly idx = signal(0);
  readonly total = signal(0);
  /** Archivos internos que no se cuentan (el índice de un proyecto). */
  readonly hidden = signal(0);
  readonly Math = Math;
  readonly name = signal('');
  readonly pct = signal(0);
  readonly eta = signal(tr('COMMON.CALCULATING'));
  readonly home = homeUrl();
  private sender: Sender | null = null;
  private target = sendTarget() ?? '';

  /** Lo que se está enviando, y cuántos han llegado enteros (para seguir tras un corte). */
  readonly pending = signal<File[]>([]);
  readonly resumeAt = signal(0);
  private wake: { release(): Promise<void> } | null = null;
  private onVisible = () => {
    if (document.visibilityState === 'visible' && this.state() === 'error' && this.pending().length) this.resume();
  };

  readonly projects = signal<ProjectSummary[]>([]);
  readonly showProjects = signal(false);

  ngOnInit() {
    document.addEventListener('visibilitychange', this.onVisible);
    this.connect();
    listProjects()
      .then((l) => this.projects.set(l))
      .catch(() => undefined);
  }

  date(t: number) {
    return new Date(t).toLocaleDateString(lang() === 'en' ? 'en' : 'es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  /** Envía un proyecto entero (con todas sus historias y ajustes). */
  async sendProject(id: string) {
    const pack = await packProject(id);
    if (!pack || !this.sender) return;
    this.showProjects.set(false);
    await this.sendFiles(pack.files);
  }

  ngOnDestroy() {
    document.removeEventListener('visibilitychange', this.onVisible);
    this.wake?.release().catch(() => undefined);
    this.sender?.stop();
  }

  async connect() {
    this.sender?.stop();
    this.state.set('connecting');
    try {
      this.sender = await Sender.connect(this.target);
      this.sender.onClose(() => {
        if (this.state() !== 'done') {
          this.error.set(tr('SEND.THE_OTHER_DEVICE_CLOSED_THE_CONNECTION'));
          this.state.set('error');
        }
      });
      this.state.set('ready');
    } catch (e) {
      this.error.set((e as Error).message);
      this.state.set('error');
    }
  }

  async send(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []).slice(0, 10);
    input.value = '';
    await this.sendFiles(files);
  }

  private async sendFiles(files: File[]) {
    if (!files.length) return;
    this.pending.set(files);
    this.resumeAt.set(0);
    await this.run();
  }

  /** Sigue enviando lo que faltaba (tras volver a la app o pulsar «Seguir enviando»). */
  async resume() {
    if (this.state() === 'sending' || this.state() === 'connecting') return;
    await this.run();
  }

  discard() {
    this.pending.set([]);
    this.resumeAt.set(0);
    this.connect();
  }

  private async run() {
    const files = this.pending();
    if (!files.length) return;
    if (!this.sender?.connected) {
      await this.connect();
      if (!this.sender?.connected) return;
    }
    const sender = this.sender;
    // El total se sabe ya: que no salga «Enviando 1 de 0» hasta el primer aviso de progreso.
    this.idx.set(0);
    this.hidden.set(isProjectBatch(files) ? 1 : 0);
    this.total.set(files.length);
    this.state.set('sending');
    // Que la pantalla no se apague mientras se envía (si el navegador lo permite).
    try {
      const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      this.wake = (await wl?.request('screen')) ?? null;
    } catch {
      this.wake = null;
    }
    try {
      this.eta.set(tr('COMMON.CALCULATING'));
      await sender.send(files, (i, total, pct, name, eta) => {
        this.eta.set(fmtTransfer(eta));
        this.idx.set(i);
        this.total.set(total);
        this.pct.set(pct);
        this.name.set(name);
      }, this.resumeAt());
      this.pending.set([]);
      this.resumeAt.set(0);
      this.state.set('done');
      track('transfer-sent');
    } catch (e) {
      track('transfer-cut');
      // Lo que ya llegó entero no se vuelve a mandar.
      this.resumeAt.set(Math.max(this.resumeAt(), sender.acked));
      this.error.set(document.visibilityState === 'hidden' ? tr('SEND.SENDING_PAUSED_WHEN_YOU_LEFT_THE') : (e as Error).message || tr('COMMON.THE_CONNECTION_WAS_LOST'));
      this.state.set('error');
    } finally {
      this.wake?.release().catch(() => undefined);
      this.wake = null;
    }
  }
}
