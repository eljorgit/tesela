import { PctPipe } from '../../../shared/pct.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { openPicker } from '../../../core/pick';
import { ChipSelect } from '../../../shared/chip-select';
import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { CutoutPicker } from './cutout-picker';
import { TextPanel } from './text-panel';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { fmtTime, n1, n2 } from '../../../core/format';
import { ADJUST_PRESETS, Adjust, NO_ADJUST, isNeutral } from '../../../core/models';
import { VideoFocus, objectLabel } from '../../../core/smart-crop';
import { lang, tr } from '../../../core/i18n';
import { SubjectPicker } from './subject-picker';
import { FillMode, cleanHolds, playSegments, playbackRate } from '../../../core/timing';
import { warmTouchCutout } from '../../../core/cutout';

@Component({
  selector: 'app-cell-panel',
  imports: [TranslatePipe, PctPipe, ChipSelect, CutoutPicker, TextPanel, FormsModule, Button, AppSlider, SubjectPicker],
  template: `
    @if (store.selectedSticker()) {
      <app-text-panel mode="layer" />
    } @else {
    @if (store.selected(); as m) {
      <div class="cell-head">
        <img [src]="m.thumb" alt="" />
        <div class="grow">
          <div class="name">{{ m.kind === 'video' ? ('COMMON.VIDEO' | translate) : ('COMMON.PHOTO_2' | translate) }} {{ index() + 1 }}</div>
          <div class="meta">{{ m.width }}×{{ m.height }}{{ m.kind === 'video' ? ' · ' + fmt(m.duration) : '' }}</div>
        </div>
        <p-button icon="bi bi-x-lg" [text]="true" [rounded]="true" severity="secondary" (onClick)="store.selectedId.set(null)" [ariaLabel]="'CELL_PANEL.DESELECT' | translate" />
      </div>

      @if (m.kind === 'video') {
        <div class="label"><i class="bi bi-scissors"></i> {{ 'CELL_PANEL.TRIM_VIDEO' | translate: { p1: n2(m.trimStart), p2: n2(m.trimEnd), p3: n2(r2(m.trimEnd) - r2(m.trimStart)) } }}</div>
        <div class="trim">
        <app-slider
          [label]="'CELL_PANEL.TRIM_VIDEO_2' | translate"
          [valueText]="trimText"
          [range]="true"
          [min]="0"
          [max]="m.duration"
          [step]="0.05"
          [ngModel]="[m.trimStart, m.trimEnd]"
          (ngModelChange)="onTrim(m.id, $event)"
        />
        </div>
      }

      <div class="slider-row">
        <span>Zoom</span>
        <app-slider [min]="20" [max]="500" [ngModel]="zoom()" (ngModelChange)="setZoom($event)" />
        <b>{{ zoom() | pct }}</b>
        <button class="reset" [disabled]="zoom() === 100" (click)="setZoom(100)" [attr.aria-label]="'COMMON.RESET' | translate"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>
      <div class="slider-row">
        <span>{{ 'COMMON.ROTATION' | translate }}</span>
        <app-slider [min]="-180" [max]="180" [ngModel]="deg()" (ngModelChange)="setDeg($event)" />
        <b>{{ deg() }}°</b>
        <button class="reset" [disabled]="deg() === 0" (click)="setDeg(0)" [attr.aria-label]="'COMMON.RESET' | translate"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>
      <div class="chips">
        <button class="chip" data-track="straighten" (click)="store.straighten(m.id)" [title]="'CELL_PANEL.LEVELS_THE_HORIZON_BUILDINGS' | translate"><i class="bi bi-rulers"></i> {{ 'CELL_PANEL.STRAIGHTEN' | translate }}</button>
      </div>

      @if (m.kind === 'video') {
        <div class="label"><i class="bi bi-clock-history"></i> {{ (store.isPost() ? 'CELL_PANEL.VIDEO_TIMING_IN_THE_POST' : 'CELL_PANEL.VIDEO_TIMING_IN_THE_STORY') | translate }}</div>
        <div class="tl" (click)="seekTrack($event)">
          @for (s of timeline().play; track $index) {
            <span class="play" [style.left.%]="s.l" [style.width.%]="s.w"></span>
          }
          @for (h of timeline().holds; track $index) {
            <span class="hold" [style.left.%]="h.l" [style.width.%]="h.w"></span>
          }
          <span class="head" [style.left.%]="(store.time() / dur()) * 100"></span>
        </div>
        <div class="tl-legend">
          <span><i class="sw play"></i> {{ 'CELL_PANEL.PLAYS' | translate }}</span><span><i class="sw hold"></i> {{ 'CELL_PANEL.PAUSE' | translate }}</span><span><i class="sw still"></i> {{ 'CELL_PANEL.STILL' | translate }}</span>
        </div>

        <div class="sub">{{ (store.isPost() ? 'CELL_PANEL.IF_IT_IS_SHORTER_THAN_THE_2' : 'CELL_PANEL.IF_IT_IS_SHORTER_THAN_THE') | translate }}</div>
        <app-chips [label]="'CELL_PANEL.IF_THE_VIDEO_IS_SHORTER' | translate" [options]="fillOptions" [value]="m.fill" (valueChange)="store.setFill(m.id, $event)" />
        @if (m.fill === 'stretch') {
          <p class="hint">{{ (m.hasAudio && n2(rate()) !== n2(1) ? 'CELL_PANEL.SPEED_TO_FILL_THE_WHOLE_TIME' : 'CELL_PANEL.SPEED_TO_FILL_NO_AUDIO') | translate: { p1: n2(rate()), p2: n2(rate()) === n2(1) ? '' : rate() < 1 ? ' ' + ('CELL_PANEL.SLOWER' | translate) : rate() > 1 ? ' ' + ('CELL_PANEL.FASTER' | translate) : '' } }}</p>
        }

        <div class="slider-row">
          <span>{{ 'COMMON.STARTS' | translate }}</span>
          <app-slider [min]="0" [max]="dur()" [step]="0.1" [valueText]="secText" [ngModel]="m.offset" (ngModelChange)="store.setOffset(m.id, $event)" />
          <b>{{ n1(m.offset) }} s</b>
          <button class="reset" [disabled]="m.offset === 0" (click)="store.setOffset(m.id, 0)" [attr.aria-label]="'COMMON.RESET' | translate">
            <i class="bi bi-arrow-counterclockwise"></i>
          </button>
        </div>

        <div class="sub between">
          <span>{{ 'CELL_PANEL.PAUSES' | translate }}</span>
          <button class="link add" (click)="store.addHold(m.id)"><i class="bi bi-pause-circle"></i> {{ 'CELL_PANEL.ADD_PAUSE' | translate }}</button>
        </div>
        @for (h of m.holds; track $index; let i = $index) {
          <div class="range-row">
            <app-slider
              [label]="'CELL_PANEL.PAUSE_2' | translate: { p1: i + 1 }"
              [valueText]="secText"
              [range]="true"
              [min]="0"
              [max]="dur()"
              [step]="0.1"
              [ngModel]="[clampT(h[0]), clampT(h[1])]"
              (ngModelChange)="store.setHold(m.id, i, $event[0], $event[1])"
            />
            <span class="range-text">{{ n1(clampT(h[0])) }}–{{ n1(clampT(h[1])) }} s</span>
            <p-button icon="bi bi-x-lg" [text]="true" [rounded]="true" severity="secondary" size="small" (onClick)="store.removeHold(m.id, i)" [ariaLabel]="'CELL_PANEL.REMOVE_PAUSE' | translate" />
          </div>
        } @empty {
          <p class="hint">{{ 'CELL_PANEL.NO_PAUSES_A_PAUSE_HOLDS_THE' | translate }}</p>
        }
      }

      @if (store.isVideo()) {
        <div class="label between">
          <span><i class="bi bi-bezier2"></i> {{ 'CELL_PANEL.FRAMING_MOVEMENT' | translate }}</span>
          @if (m.keyframes.length) {
            <button class="link" (click)="store.clearKeyframes(m.id)">{{ 'CELL_PANEL.REMOVE_MOVEMENT' | translate }}</button>
          }
        </div>
        <div class="kf-track" (click)="seekTrack($event)">
          @for (k of m.keyframes; track $index) {
            <button
              class="kf"
              [class.on]="kfNow() === k"
              [style.left.%]="(k.t / dur()) * 100"
              (click)="$event.stopPropagation(); goTo(k.t)"
              [attr.aria-label]="'CELL_PANEL.POINT_AT_S' | translate: { p1: n1(k.t) }"
            ></button>
          }
          <span class="head" [style.left.%]="(store.time() / dur()) * 100"></span>
        </div>
        <div class="tools kf-tools">
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, -1)" [attr.aria-label]="'CELL_PANEL.PREVIOUS_POINT' | translate">
            <i class="bi bi-chevron-bar-left"></i>
          </button>
          @if (kfNow()) {
            <button class="tool row" data-kf-toggle (click)="store.removeKeyframe(m.id); refocus('[data-kf-toggle]')"><i class="bi bi-dash-circle"></i><span>{{ 'CELL_PANEL.DELETE_POINT' | translate }}</span></button>
          } @else {
            <button class="tool row" data-kf-toggle (click)="store.addKeyframe(m.id); refocus('[data-kf-toggle]')"><i class="bi bi-plus-circle"></i><span>{{ 'CELL_PANEL.POINT_AT_S' | translate: { p1: n1(store.time()) } }}</span></button>
          }
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, 1)" [attr.aria-label]="'CELL_PANEL.NEXT_POINT' | translate">
            <i class="bi bi-chevron-bar-right"></i>
          </button>
        </div>
        @if (m.keyframes.length > 1) {
          <app-chips [label]="'COMMON.MOTION' | translate" [options]="easeOptions" [value]="m.ease" (valueChange)="store.setEase(m.id, $event)" />
        }
        <p class="hint">
          @if (m.keyframes.length) {
            {{ 'CELL_PANEL.MOVE_THE_TIME_AND_REFRAME_WITH' | translate }}
          } @else {
            {{ 'CELL_PANEL.ADD_A_POINT_WITH_THE_CURRENT' | translate }}
          }
        </p>
      }

      @if (m.kind === 'image') {
        <div class="label">{{ 'COMMON.PHOTO_BACKGROUND' | translate }}</div>
        <app-chips [label]="'COMMON.PHOTO_BACKGROUND' | translate" [options]="cutOptions" [value]="!!m.bgRemoved" (valueChange)="setCut(m.id, $event)" [disabled]="!!store.cutting()" />
        <div class="chips" style="margin-top: 8px">
          @if (m.bgRemoved) {
            <button class="chip" (click)="openCut(m.id)"><i class="bi bi-hand-index"></i> {{ 'COMMON.CHOOSE_WHAT_TO_CUT_OUT' | translate }}</button>
          }
          <button class="chip" (click)="cutToTop(m.id)" [disabled]="!!store.cutting()"><i class="bi bi-layers"></i> {{ 'COMMON.PUT_ON_TOP_CUT_OUT' | translate }}</button>
        </div>
        <p class="hint">
          @if (store.cutting() === m.id) {
            <i class="bi bi-arrow-repeat spin"></i> {{ 'CELL_PANEL.REMOVING_BACKGROUND' | translate }}
          } @else {
            {{ 'CELL_PANEL.PUT_ON_TOP_TAKES_THE_CUT' | translate }}
          }
        </p>
        <app-cutout-picker #cutPicker [(visible)]="cutOpen" [mediaId]="m.id" [target]="cutTarget()" (done)="onCutDone(m.id)" />
      }

      <div class="label">{{ 'COMMON.SMART_FRAMING' | translate }}</div>
      <div class="tools two">
        <button class="tool row" [class.active]="m.smart === true" [attr.aria-pressed]="m.smart === true" (click)="store.setSmart(m.id, m.smart !== true)">
          <i [class]="m.smart === true ? 'bi bi-bullseye' : 'bi bi-magic'"></i>
          <span>{{ (m.smart === true ? (m.kind === 'video' ? 'CELL_PANEL.FRAMED_UNDO_2' : 'CELL_PANEL.FRAMED_UNDO') : m.kind === 'video' ? 'COMMON.FRAME_THIS_ONE_2' : 'COMMON.FRAME_THIS_ONE') | translate }}</span>
        </button>
        @if (m.kind === 'video' && m.smart === true) {
          <button class="tool row" (click)="pickerOpen.set(true)" [disabled]="!!store.smartBusy()">
            <i class="bi bi-person-bounding-box"></i><span>{{ 'COMMON.CHOOSE_WHO_TO_FOLLOW' | translate }}</span>
          </button>
        }
      </div>
      @if (m.smart === true) {
        <p class="hint">
          @if (store.smartBusy()) {
            <i class="bi bi-arrow-repeat spin"></i> {{ store.smartBusy() === 'first' ? ('COMMON.GETTING_READY_FIRST_TIME_ONLY' | translate) : ('COMMON.SEARCHING' | translate: { p1: store.smartBusy() }) }}
          } @else {
            {{ smartText() }}
          }
        </p>
        @if (hasTrack()) {
          <div class="tools">
            <button class="tool row" [class.active]="m.follow !== false" [attr.aria-pressed]="m.follow !== false" (click)="store.setFollow(m.id, m.follow === false)">
              <i class="bi bi-crosshair"></i><span>{{ m.follow !== false ? ('CELL_PANEL.FOLLOWING_THE_SUBJECT' | translate) : ('CELL_PANEL.FOLLOW_THE_SUBJECT' | translate) }}</span>
            </button>
          </div>
        }
      }
      <app-subject-picker [(visible)]="pickerOpen" [item]="m" />

      <div class="label">{{ 'CELL_PANEL.COLOR_ADJUSTMENTS' | translate }}</div>
      <div class="chips">
        @for (p of presets; track p.id) {
          <button class="chip" [class.active]="isPreset(m.adjust, p.adjust)" [attr.aria-pressed]="isPreset(m.adjust, p.adjust)" (click)="store.setAdjust(m.id, p.adjust)">{{ p.label }}</button>
        }
      </div>
      @for (s of adjSliders; track s.key) {
        <div class="slider-row">
          <span>{{ s.label }}</span>
          <app-slider [min]="-100" [max]="100" [ngModel]="adj()[s.key]" (ngModelChange)="setAdj(m.id, s.key, $event)" />
          <b>{{ adj()[s.key] > 0 ? '+' : '' }}{{ adj()[s.key] }}</b>
          <button class="reset" [disabled]="!adj()[s.key]" (click)="setAdj(m.id, s.key, 0)" [attr.aria-label]="'COMMON.RESET' | translate">
            <i class="bi bi-arrow-counterclockwise"></i>
          </button>
        </div>
      }
      <div class="tools two">
        <button class="tool row" [class.active]="adj().bw" [attr.aria-pressed]="adj().bw" (click)="store.setAdjust(m.id, { bw: !adj().bw })">
          <i class="bi bi-circle-half"></i><span>{{ 'CELL_PANEL.BLACK_AND_WHITE' | translate }}</span>
        </button>
        <button class="tool row" [disabled]="neutral()" (click)="store.setAdjust(m.id, noAdjust)">
          <i class="bi bi-arrow-counterclockwise"></i><span>{{ 'CELL_PANEL.RESET_ADJUSTMENTS' | translate }}</span>
        </button>
      </div>

      <div class="label">{{ 'CELL_PANEL.IMAGE' | translate }}</div>
      <div class="tools">
        <button class="tool" (click)="store.rotate90(m.id)"><i class="bi bi-arrow-clockwise"></i><span>{{ 'COMMON.ROTATE_90' | translate }}</span></button>
        <button class="tool" (click)="store.fitInside(m.id)"><i class="bi bi-fullscreen-exit"></i><span>{{ 'CELL_PANEL.FIT' | translate }}</span></button>
        <button class="tool" (click)="store.resetTransform(m.id)"><i class="bi bi-arrows-fullscreen"></i><span>{{ 'CELL_PANEL.FILL' | translate }}</span></button>
      </div>

      <div class="label">{{ 'CELL_PANEL.POSITION_IN_THE_COLLAGE_OF' | translate: { p1: index() + 1, p2: store.media().length } }}</div>
      <div class="tools two">
        <button class="tool row" [disabled]="index() === 0" (click)="store.move(m.id, -1)">
          <i class="bi bi-arrow-left"></i><span>{{ 'CELL_PANEL.MOVE_EARLIER' | translate }}</span>
        </button>
        <button class="tool row" [disabled]="index() === store.media().length - 1" (click)="store.move(m.id, 1)">
          <span>{{ 'CELL_PANEL.MOVE_LATER' | translate }}</span><i class="bi bi-arrow-right"></i>
        </button>
      </div>
      <p class="hint">{{ 'CELL_PANEL.YOU_CAN_ALSO_LONG_PRESS_A' | translate }}</p>
      <button class="tool row" (click)="store.openOrganizer(m.id)">
        <i class="bi bi-grid-3x3-gap"></i><span>{{ (store.isPost() ? 'CELL_PANEL.MOVE_TO_ANOTHER_POST' : 'CELL_PANEL.MOVE_TO_ANOTHER_STORY') | translate }}</span>
      </button>

      <div class="label">{{ 'CELL_PANEL.FILE' | translate }}</div>
      <div class="tools two">
        <button class="tool row" data-replace (click)="pick(replace, remoteReplace(m.id))"><i class="bi bi-file-earmark-image"></i><span>{{ 'CELL_PANEL.REPLACE' | translate }}</span></button>
        <button class="tool row danger" (click)="store.removeMedia(m.id)"><i class="bi bi-trash3"></i><span>{{ 'COMMON.REMOVE' | translate }}</span></button>
      </div>
      <input #replace type="file" accept="image/*,video/*" hidden (change)="onReplace(m.id, replace)" />
    } @else {
      <div class="empty">
        <i class="bi bi-hand-index"></i>
        <p>{{ 'CELL_PANEL.TAP_A_PHOTO_OR_VIDEO_IN' | translate }}</p>
      </div>
    }
    }
  `,
  styleUrl: './panels.scss',
})
export class CellPanel {
  readonly pick = openPicker;
  remoteReplace(id: string) {
    return () => this.store.receiveInto((files) => files[0] && this.store.replaceMedia(id, files[0]));
  }
  readonly store = inject(EditorStore);
  readonly fmt = fmtTime;
  readonly cutOptions = [
    { get label() { return tr('COMMON.WITH_BACKGROUND'); }, value: false },
    { get label() { return tr('COMMON.REMOVE_BACKGROUND'); }, value: true, icon: 'bi-scissors' },
  ];
  readonly cutOpen = signal(false);
  readonly cutPicker = viewChild<CutoutPicker>('cutPicker');

  readonly cutTarget = signal<'cell' | 'top'>('cell');
  private readonly onRequest = effect(() => {
    const r = this.store.openRequest();
    if (!r || r.what !== 'cut') return;
    const top = r.id.startsWith('top:');
    const id = top ? r.id.slice(4) : r.id;
    const m = untracked(() => this.store.selected());
    if (!m || m.id !== id) return;
    untracked(() => {
      this.store.openRequest.set(null);
      if (top) this.cutToTop(id);
      else this.openCut(id);
    });
  });

  openCut(_id: string, target: 'cell' | 'top' = 'cell') {
    this.cutTarget.set(target);
    this.cutPicker()?.reset();
    this.cutOpen.set(true);
  }

  /** Recorte hecho desde «Poner encima»: se crea la capa y se cierra. */
  onCutDone(_id: string) {
    // El recorte ya se ha aplicado (y, desde «Poner encima», ya está la capa creada).
    this.cutOpen.set(false);
  }

  setCut(id: string, on: boolean) {
    const m = this.store.mediaById(id);
    if (on && !m?.cutoutEl) this.openCut(id);
    else this.store.setBgRemoved(id, on);
  }

  /** Copia lo recortado como foto libre encima (si aún no hay recorte, primero personas automático). */
  async cutToTop(id: string) {
    // Si aún no hay recorte, primero se elige qué recortar (tocando o rodeando).
    const m = this.store.mediaById(id);
    if (m?.cutoutEl) await this.store.stickerFromCell(id);
    else this.openCut(id, 'top');
  }

  /** Al elegir una foto se prepara el recorte por toque: si luego se pulsa «Quitar el fondo», ya está. */
  private readonly warmCutout = effect(() => {
    if (this.store.selected()?.kind === 'image') untracked(() => setTimeout(() => warmTouchCutout(), 1200));
  });

  readonly index = computed(() => {
    const s = this.store.selected();
    return s ? this.store.media().indexOf(s) : -1;
  });
  /** Encuadre actual (sigue al tiempo si hay puntos de movimiento). */
  readonly cur = computed(() => {
    this.store.time();
    const m = this.store.selected();
    return m ? this.store.currentTransform(m) : null;
  });
  readonly zoom = computed(() => Math.round((this.cur()?.scale ?? 1) * 100));

  readonly pickerOpen = signal(false);
  /** Qué ha encontrado el encuadre inteligente en esta foto o vídeo. */
  readonly smartText = computed(() => {
    this.store.version();
    const f = this.store.selected()?.focus;
    if (f === undefined) return tr('CELL_PANEL.WAITING_TO_BE_ANALYZED');
    if (!f) return tr('CELL_PANEL.COULD_NOT_BE_ANALYZED');
    if (f.kind === 'face') return tr('CELL_PANEL.CENTERED_ON_THE_FACES');
    if (f.kind === 'object') return f.label ? tr('CELL_PANEL.CENTERED_ON', { p1: objectLabel(f.label) }) : tr('CELL_PANEL.CENTERED_ON_WHAT_YOU_CHOSE');
    return tr('CELL_PANEL.CENTERED_ON_WHAT_STANDS_OUT_MOST');
  });
  readonly hasTrack = computed(() => {
    this.store.version();
    const m = this.store.selected();
    return m?.kind === 'video' && !!(m.focus as VideoFocus | null | undefined)?.track?.length;
  });

  readonly presets = ADJUST_PRESETS;
  readonly noAdjust = NO_ADJUST;
  readonly adjSliders: { key: 'brightness' | 'contrast' | 'saturation' | 'warmth'; label: string }[] = [
    { key: 'brightness', get label() { return tr('CELL_PANEL.BRIGHTNESS'); } },
    { key: 'contrast', get label() { return tr('CELL_PANEL.CONTRAST'); } },
    { key: 'saturation', get label() { return tr('COMMON.SATURATION'); } },
    { key: 'warmth', get label() { return tr('CELL_PANEL.WARMTH'); } },
  ];
  readonly adj = computed<Adjust>(() => this.store.selected()?.adjust ?? NO_ADJUST);
  readonly neutral = computed(() => isNeutral(this.store.selected()?.adjust));

  setAdj(id: string, key: 'brightness' | 'contrast' | 'saturation' | 'warmth', v: number) {
    const patch: Partial<Adjust> = {};
    patch[key] = v;
    this.store.setAdjust(id, patch);
  }

  isPreset(a: Adjust | undefined, p: Adjust) {
    const x = a ?? NO_ADJUST;
    return x.brightness === p.brightness && x.contrast === p.contrast && x.saturation === p.saturation && x.warmth === p.warmth && x.bw === p.bw;
  }
  readonly kfNow = computed(() => {
    this.store.time();
    const m = this.store.selected();
    return m ? this.store.keyframeAtNow(m) : null;
  });
  readonly dur = computed(() => Math.max(0.1, this.store.duration()));
  readonly easeOptions = [
    { get label() { return tr('CELL_PANEL.SMOOTH_CURVE'); }, value: 'smooth' },
    { get label() { return tr('CELL_PANEL.LINEAR'); }, value: 'linear' },
  ];
  readonly deg = computed(() => {
    const r = this.cur()?.rotation ?? 0;
    let d = Math.round((r * 180) / Math.PI) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  });

  readonly fillOptions: { label: string; value: FillMode }[] = [
    { get label() { return tr('CELL_PANEL.FREEZE'); }, value: 'freeze' },
    { get label() { return tr('CELL_PANEL.LOOP'); }, value: 'loop' },
    { get label() { return tr('CELL_PANEL.ADJUST_SPEED'); }, value: 'stretch' },
  ];

  readonly rate = computed(() => {
    const m = this.store.selected();
    return m ? playbackRate(m, this.dur()) : 1;
  });

  /** Barra de tiempo: tramos en que se reproduce y pausas (en % de la historia). */
  readonly timeline = computed(() => {
    const m = this.store.selected();
    const D = this.dur();
    if (!m || m.kind !== 'video') return { play: [], holds: [] };
    const pct = (a: number, b: number) => ({ l: (a / D) * 100, w: ((b - a) / D) * 100 });
    return {
      play: playSegments(m, D).map((s) => pct(s.t0, s.t1)),
      holds: cleanHolds(m, D).map(([a, b]) => pct(a, b)),
    };
  });

  clampT(v: number) {
    return Math.min(v, this.dur());
  }

  private lastTrim: [number, number] | null = null;

  onTrim(id: string, v: [number, number]) {
    const m = this.store.selected();
    if (!m) return;
    // Enseña el fotograma del extremo que se está moviendo.
    const moved = this.lastTrim && Math.abs(this.lastTrim[1] - v[1]) > Math.abs(this.lastTrim[0] - v[0]) ? v[1] : v[0];
    this.lastTrim = [...v];
    this.store.setTrim(id, v[0], v[1]);
    this.store.previewFrame(id, moved);
  }

  setZoom(v: number) {
    const m = this.store.selected();
    if (!m) return;
    this.store.applyTransform(m, { ...this.store.currentTransform(m), scale: v / 100 });
  }

  setDeg(v: number) {
    const m = this.store.selected();
    if (!m) return;
    this.store.applyTransform(m, { ...this.store.currentTransform(m), rotation: (v * Math.PI) / 180 });
  }

  seekTrack(e: MouseEvent) {
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    this.store.pause();
    this.store.seek(((e.clientX - r.left) / r.width) * this.dur());
  }

  goTo(t: number) {
    this.store.pause();
    this.store.seek(t);
  }

  /** El botón pulsado se cambia por otro (p. ej. «Punto en…» ↔ «Borrar punto»): el foco pasa al nuevo. */
  refocus(sel: string) {
    setTimeout(() => (document.querySelector(sel) as HTMLElement | null)?.focus());
  }

  readonly secText = (v: number) => `${n1(v ?? 0)} s`;
  /** El recorte va de 0,05 en 0,05 s: con dos decimales, cada pulsación se oye y coincide con lo que se ve. */
  readonly trimText = (v: number) => `${n2(v ?? 0)} s`;
  readonly n2 = n2;
  readonly r2 = (v: number) => Math.round((v ?? 0) * 100) / 100;
  readonly n1 = n1;
  /** Redondeado a décimas como se enseña (así la duración es la resta de lo que se lee). */
  readonly r1 = (v: number) => Math.round((v ?? 0) * 10) / 10;

  onReplace(id: string, input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    // Al volver de elegir el archivo, el foco sigue en «Reemplazar» (no salta al principio de la página).
    Promise.resolve(this.store.replaceMedia(id, f)).finally(() =>
      setTimeout(() => (document.querySelector('[data-replace]') as HTMLElement | null)?.focus(), 30),
    );
  }
}
