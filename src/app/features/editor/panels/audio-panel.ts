import { ChipSelect } from '../../../shared/chip-select';
import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { mergeRanges } from '../../../core/exporter';
import { fmtTime, n1 } from '../../../core/format';
import { MAX_STORY_SECONDS, MediaItem } from '../../../core/models';

@Component({
  selector: 'app-audio-panel',
  imports: [ChipSelect, FormsModule, Button, AppSlider],
  template: `
    @if (!store.isVideo()) {
      <p class="hint">Añade algún vídeo para elegir duración y sonido. Con solo fotos se exporta una imagen.</p>
    } @else {
      <div class="label">Duración · {{ fmt(store.duration()) }}</div>
      @if (store.hasVideo()) {
      <app-chips label="Duración" [options]="modes" [value]="store.story().durationMode" (valueChange)="store.setStory({ durationMode: $event })" />
      }
      @if (store.story().durationMode === 'manual' || !store.hasVideo()) {
        <div class="slider-row">
          <span>Segundos</span>
          <app-slider
            [min]="1"
            [max]="maxSeconds"
            [step]="0.5"
            [ngModel]="store.story().manualDuration"
            (ngModelChange)="store.setStory({ manualDuration: $event })"
          />
          <b>{{ store.story().manualDuration }}</b>
        <button class="reset" [disabled]="store.story().manualDuration === 15" (click)="store.setStory({ manualDuration: 15 })" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
        </div>
      }
      <p class="hint">Qué hace cada vídeo si dura menos (congelar, repetir o ajustar la velocidad), cuándo empieza y sus pausas se elige en la pestaña Selección.</p>

      <div class="label between">
        <span>Sonido</span>
        @if (tracks().length > 1) {
          <span class="quick">
            <button class="link" (click)="store.allAudio()">Todos a la vez</button>
          </span>
        }
      </div>
      @if (!tracks().length) {
        <p class="hint">Solo hay fotos: el vídeo sale sin sonido.</p>
      }

      @for (v of tracks(); track v.m.id) {
        <div class="track" [class.off]="!v.on">
          <div class="track-head">
            <img [src]="v.m.thumb" alt="" />
            <div class="grow">
              <div class="name">Vídeo {{ v.index + 1 }}</div>
              <div class="meta">{{ v.m.hasAudio ? (v.on ? 'Suena en ' + v.ranges.length + ' franja(s)' : 'Silenciado') : 'Sin pista de audio' }}</div>
            </div>
            @if (v.m.hasAudio) {
              <button class="link" (click)="store.soloAudio(v.m.id)">Solo este</button>
              <button
                class="spk"
                [class.off]="!v.on"
                (click)="store.setSoundOn(v.m.id, !v.on)"
                [attr.aria-label]="v.on ? 'Silenciar este vídeo' : 'Activar el sonido de este vídeo'"
              >
                <i [class]="v.on ? 'bi bi-volume-up-fill' : 'bi bi-volume-mute-fill'"></i>
              </button>
            }
          </div>

          @if (v.m.hasAudio) {
            <div class="timeline">
              @for (r of v.ranges; track $index) {
                <span class="on" [style.left.%]="(r[0] / dur()) * 100" [style.width.%]="((r[1] - r[0]) / dur()) * 100"></span>
              }
              <span class="head" [style.left.%]="(store.time() / dur()) * 100"></span>
            </div>

            @if (v.on) {
              <div class="slider-row">
                <span>Volumen</span>
                <app-slider [min]="0" [max]="100" [ngModel]="v.m.volume * 100" (ngModelChange)="store.setVolume(v.m.id, $event / 100)" />
                <b>{{ (v.m.volume * 100).toFixed(0) }}</b>
        <button class="reset" [disabled]="v.m.volume === 1" (click)="store.setVolume(v.m.id, 1)" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
              </div>
              @for (r of v.m.audioRanges; track $index; let i = $index) {
                <div class="range-row">
                  <app-slider
                    [label]="'Sonido del vídeo ' + (v.index + 1) + ', franja ' + (i + 1)"
                    [range]="true"
                    [min]="0"
                    [max]="dur()"
                    [step]="0.1"
                    [ngModel]="[clamp(r[0]), clamp(r[1])]"
                    (ngModelChange)="store.setRange(v.m.id, i, $event[0], $event[1])"
                  />
                  <span class="range-text">{{ n1(clamp(r[0])) }}–{{ n1(clamp(r[1])) }} s</span>
                  @if (v.m.audioRanges.length > 1) {
                  <p-button
                    icon="bi bi-x-lg"
                    [text]="true"
                    [rounded]="true"
                    severity="secondary"
                    size="small"
                    (onClick)="store.removeRange(v.m.id, i)"
                    ariaLabel="Quitar esta franja"
                  />
                  }
                </div>
              }
              <button class="link add" (click)="store.addRange(v.m.id)"><i class="bi bi-plus"></i> Añadir franja</button>
            }
          }
        </div>
      }
    }
  `,
  styleUrl: './panels.scss',
})
export class AudioPanel {
  readonly store = inject(EditorStore);
  readonly fmt = fmtTime;
  readonly n1 = n1;
  readonly maxSeconds = MAX_STORY_SECONDS;
  readonly modes = [
    { label: 'Automática', value: 'auto' },
    { label: 'Manual', value: 'manual' },
  ];

  readonly dur = computed(() => Math.max(0.1, this.store.duration()));

  readonly tracks = computed(() => {
    this.store.version();
    const d = this.dur();
    const media = this.store.media();
    return this.store.videos().map((m: MediaItem) => {
      const ranges = mergeRanges(m.audioRanges, d);
      return { m, index: media.indexOf(m), ranges, on: m.audioRanges.length > 0 };
    });
  });

  clamp(v: number) {
    return Math.min(v, this.dur());
  }
}
