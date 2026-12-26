import { TranslatePipe } from '@ngx-translate/core';
import { tr } from '../../../core/i18n';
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
  imports: [TranslatePipe, ChipSelect, FormsModule, Button, AppSlider],
  template: `
    @if (!store.isVideo()) {
      <p class="hint">{{ 'AUDIO_PANEL.ADD_A_VIDEO_TO_CHOOSE_DURATION' | translate }}</p>
    } @else {
      <div class="label">{{ 'AUDIO_PANEL.DURATION' | translate: { p1: fmt(store.duration()) } }}</div>
      @if (store.hasVideo()) {
      <app-chips [label]="'AUDIO_PANEL.DURATION_2' | translate" [options]="modes" [value]="store.story().durationMode" (valueChange)="store.setStory({ durationMode: $event })" />
      }
      @if (store.story().durationMode === 'manual' || !store.hasVideo()) {
        <div class="slider-row">
          <span>{{ 'AUDIO_PANEL.SECONDS' | translate }}</span>
          <app-slider
            [min]="1"
            [max]="maxSeconds"
            [step]="0.5"
            [ngModel]="store.story().manualDuration"
            (ngModelChange)="store.setStory({ manualDuration: $event })"
            [valueText]="secondsText"
          />
          <b>{{ n1(store.story().manualDuration) }} s</b>
        <button class="reset" [disabled]="store.story().manualDuration === 15" (click)="store.setStory({ manualDuration: 15 })" [attr.aria-label]="'COMMON.RESET' | translate"><i class="bi bi-arrow-counterclockwise"></i></button>
        </div>
      }
      <p class="hint">{{ 'AUDIO_PANEL.WHAT_EACH_VIDEO_DOES_IF_IT' | translate }}</p>

      <div class="label between">
        <span>{{ 'COMMON.SOUND' | translate }}</span>
        @if (tracks().length > 1) {
          <span class="quick">
            <button class="link" (click)="store.allAudio()">{{ 'AUDIO_PANEL.ALL_AT_ONCE' | translate }}</button>
          </span>
        }
      </div>
      @if (!tracks().length) {
        <p class="hint">{{ 'AUDIO_PANEL.ONLY_PHOTOS_THE_VIDEO_HAS_NO' | translate }}</p>
      }

      @for (v of tracks(); track v.m.id) {
        <div class="track" [class.off]="!v.on">
          <div class="track-head">
            <img [src]="v.m.thumb" alt="" />
            <div class="grow">
              <div class="name">{{ 'AUDIO_PANEL.VIDEO' | translate: { p1: v.index + 1 } }}</div>
              <div class="meta">{{ v.m.hasAudio ? (v.on ? ((v.ranges.length === 1 ? 'AUDIO_PANEL.PLAYS_IN_RANGE' : 'AUDIO_PANEL.PLAYS_IN_RANGES') | translate: { p1: v.ranges.length }) : ('AUDIO_PANEL.MUTED' | translate)) : ('AUDIO_PANEL.NO_AUDIO_TRACK' | translate) }}</div>
            </div>
            @if (v.m.hasAudio) {
              <button class="link" (click)="store.soloAudio(v.m.id)">{{ 'AUDIO_PANEL.ONLY_THIS_ONE' | translate }}</button>
              <button
                class="spk"
                [class.off]="!v.on"
                (click)="store.setSoundOn(v.m.id, !v.on)"
                [attr.aria-label]="v.on ? ('COMMON.MUTE_THIS_VIDEO' | translate) : ('COMMON.UNMUTE_THIS_VIDEO' | translate)"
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
                <span>{{ 'AUDIO_PANEL.VOLUME' | translate }}</span>
                <app-slider [min]="0" [max]="100" [ngModel]="v.m.volume * 100" (ngModelChange)="store.setVolume(v.m.id, $event / 100)" />
                <b>{{ (v.m.volume * 100).toFixed(0) }}</b>
        <button class="reset" [disabled]="v.m.volume === 1" (click)="store.setVolume(v.m.id, 1)" [attr.aria-label]="'COMMON.RESET' | translate"><i class="bi bi-arrow-counterclockwise"></i></button>
              </div>
              @for (r of v.m.audioRanges; track $index; let i = $index) {
                <div class="range-row">
                  <app-slider
                    [label]="'AUDIO_PANEL.SOUND_OF_VIDEO_RANGE' | translate: { p1: v.index + 1, p2: i + 1 }"
                    [range]="true"
                    [min]="0"
                    [max]="dur()"
                    [step]="0.1"
                    [ngModel]="[clamp(r[0]), clamp(r[1])]"
                    (ngModelChange)="store.setRange(v.m.id, i, $event[0], $event[1])"
                    [valueText]="secondsText"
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
                    [ariaLabel]="'AUDIO_PANEL.REMOVE_THIS_RANGE' | translate"
                  />
                  }
                </div>
              }
              <button class="link add" (click)="store.addRange(v.m.id)"><i class="bi bi-plus"></i> {{ 'AUDIO_PANEL.ADD_RANGE' | translate }}</button>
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
  /** Lo que oye un lector de pantalla en los deslizadores de tiempo: «6,5 s». */
  readonly secondsText = (v: number) => n1(v) + ' s';
  readonly maxSeconds = MAX_STORY_SECONDS;
  readonly modes = [
    { get label() { return tr('AUDIO_PANEL.AUTOMATIC'); }, value: 'auto' },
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
