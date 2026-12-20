import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { ProgressBar } from 'primeng/progressbar';
import { Sender, fmtEta, homeUrl, sendTarget } from '../../core/transfer';

type State = 'connecting' | 'ready' | 'sending' | 'done' | 'error';

/** Pantalla del móvil tras escanear el QR: elige fotos y vídeos y los envía al otro dispositivo. */
@Component({
  selector: 'app-send',
  imports: [Button, ProgressBar],
  template: `
    <div class="wrap">
      <a class="logo" [href]="home" title="Ir a tesela" aria-label="Ir a la pantalla principal de tesela">
        <span></span><span></span><span></span><span></span>
      </a>
      <h1>Enviar a tesela</h1>

      @switch (state()) {
        @case ('connecting') {
          <p class="muted"><i class="bi bi-arrow-repeat spin"></i> Conectando con el otro dispositivo…</p>
        }
        @case ('ready') {
          <p class="muted">Conectado. Elige las fotos y vídeos (hasta 10) y aparecerán en el otro dispositivo.</p>
          <p-button label="Elegir y enviar" icon="bi bi-send" size="large" (onClick)="input.click()" />
        }
        @case ('sending') {
          <p class="muted">Enviando {{ idx() + 1 }} de {{ total() }} · {{ pct() }}% · {{ eta() }}</p>
          <p-progressbar [value]="pct()" [showValue]="false" class="bar" />
          <p class="muted small">No cierres esta pantalla hasta que termine.</p>
        }
        @case ('done') {
          <p class="ok"><i class="bi bi-check-circle-fill"></i> Enviado. Ya puedes seguir en el otro dispositivo.</p>
          <p-button label="Enviar más" icon="bi bi-plus-lg" severity="secondary" [outlined]="true" (onClick)="input.click()" />
        }
        @case ('error') {
          <p class="error"><i class="bi bi-wifi-off"></i> {{ error() }}</p>
          <p-button label="Reintentar" icon="bi bi-arrow-clockwise" severity="secondary" [outlined]="true" (onClick)="connect()" />
        }
      }
      <a class="go-home" [href]="home"><i class="bi bi-house"></i> Crear una historia en este dispositivo</a>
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
  readonly state = signal<State>('connecting');
  readonly error = signal('');
  readonly idx = signal(0);
  readonly total = signal(0);
  readonly name = signal('');
  readonly pct = signal(0);
  readonly eta = signal('calculando…');
  readonly home = homeUrl();
  private sender: Sender | null = null;
  private target = sendTarget() ?? '';

  ngOnInit() {
    this.connect();
  }

  ngOnDestroy() {
    this.sender?.stop();
  }

  async connect() {
    this.sender?.stop();
    this.state.set('connecting');
    try {
      this.sender = await Sender.connect(this.target);
      this.sender.onClose(() => {
        if (this.state() !== 'done') {
          this.error.set('El otro dispositivo ha cerrado la conexión.');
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
    if (!files.length || !this.sender) return;
    if (!this.sender.connected) {
      await this.connect();
      if (!this.sender?.connected) return;
    }
    this.state.set('sending');
    try {
      this.eta.set('calculando…');
      await this.sender.send(files, (i, total, pct, name, eta) => {
        this.eta.set(fmtEta(eta));
        this.idx.set(i);
        this.total.set(total);
        this.pct.set(pct);
        this.name.set(name);
      });
      this.state.set('done');
    } catch (e) {
      this.error.set((e as Error).message || 'Se ha cortado la conexión.');
      this.state.set('error');
    }
  }
}
