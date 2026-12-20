import { Component, inject, signal } from '@angular/core';
import { Button } from 'primeng/button';
import { EditorStore } from '../../core/editor-store';
import { MAX_MEDIA } from '../../core/models';
import { ReceiveDialog } from '../../shared/receive-dialog';

@Component({
  selector: 'app-home',
  imports: [Button, ReceiveDialog],
  template: `
    <div
      class="drop"
      [class.over]="over()"
      (dragover)="$event.preventDefault(); over.set(true)"
      (dragleave)="over.set(false)"
      (drop)="onDrop($event)"
    >
      <div class="logo">
        <span></span><span></span><span></span><span></span>
      </div>
      <h1>tesela</h1>
      <p class="sub">Collages de fotos y vídeos para tus historias de Instagram.</p>

      <p-button
        label="Elegir fotos y vídeos"
        icon="bi bi-images"
        size="large"
        [loading]="store.loading()"
        (onClick)="input.click()"
      />
      <input #input type="file" accept="image/*,video/*" multiple hidden (change)="onPick(input)" />
      <p-button
        label="Desde otro dispositivo"
        icon="bi bi-qr-code"
        severity="secondary"
        [outlined]="true"
        (onClick)="receiveOpen.set(true)"
      />
      <app-receive-dialog [(visible)]="receiveOpen" />

      <ul class="facts">
        <li><i class="bi bi-collection"></i> De 1 a {{ max }} archivos</li>
        <li><i class="bi bi-phone"></i> 9:16 · hasta 4K</li>
        <li><i class="bi bi-shield-lock"></i> Todo se procesa en tu dispositivo</li>
      </ul>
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
    .drop {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 18px;
      padding: 48px 28px;
      border-radius: 24px;
      border: 1px dashed transparent;
      max-width: 440px;
      width: 100%;
      transition: border-color 0.2s, background 0.2s;
    }
    .drop.over {
      border-color: var(--muted);
      background: rgba(255, 255, 255, 0.03);
    }
    .logo {
      display: grid;
      grid-template-columns: 22px 14px;
      grid-template-rows: 14px 22px;
      gap: 4px;
    }
    .logo span {
      background: var(--text);
      border-radius: 4px;
    }
    .logo span:nth-child(2),
    .logo span:nth-child(3) {
      opacity: 0.45;
    }
    h1 {
      margin: 0;
      font-size: 34px;
      font-weight: 600;
      letter-spacing: -0.04em;
    }
    .sub {
      margin: -8px 0 10px;
      color: var(--muted);
      line-height: 1.5;
    }
    .facts {
      list-style: none;
      padding: 0;
      margin: 14px 0 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
    }
    .facts i {
      margin-right: 6px;
    }
  `,
})
export class Home {
  readonly store = inject(EditorStore);
  readonly over = signal(false);
  readonly receiveOpen = signal(false);
  readonly max = MAX_MEDIA;

  onPick(input: HTMLInputElement) {
    if (input.files?.length) this.store.addFiles(input.files);
    input.value = '';
  }

  onDrop(e: DragEvent) {
    e.preventDefault();
    this.over.set(false);
    if (e.dataTransfer?.files.length) this.store.addFiles(e.dataTransfer.files);
  }
}
