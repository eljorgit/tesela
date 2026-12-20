import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Button } from 'primeng/button';
import { SelectButton } from 'primeng/selectbutton';
import { AppSlider } from '../../../shared/slider';
import { EditorStore } from '../../../core/editor-store';
import { fmtTime } from '../../../core/format';
import { ADJUST_PRESETS, Adjust, NO_ADJUST, isNeutral } from '../../../core/models';
import { FillMode, cleanHolds, playSegments, playbackRate } from '../../../core/timing';

@Component({
  selector: 'app-cell-panel',
  imports: [FormsModule, Button, AppSlider, SelectButton],
  template: `
    @if (store.selected(); as m) {
      <div class="cell-head">
        <img [src]="m.thumb" alt="" />
        <div class="grow">
          <div class="name">{{ m.kind === 'video' ? 'Vídeo' : 'Foto' }} {{ index() + 1 }}</div>
          <div class="meta">{{ m.width }}×{{ m.height }}{{ m.kind === 'video' ? ' · ' + fmt(m.duration) : '' }}</div>
        </div>
        <p-button icon="bi bi-x-lg" [text]="true" [rounded]="true" severity="secondary" (onClick)="store.selectedId.set(null)" ariaLabel="Deseleccionar" />
      </div>

      @if (m.kind === 'video') {
        <div class="label"><i class="bi bi-scissors"></i> Recortar vídeo · {{ fmt(m.trimStart) }} – {{ fmt(m.trimEnd) }} ({{ fmt(m.trimEnd - m.trimStart) }})</div>
        <div class="trim">
        <app-slider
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
        <b>{{ zoom() }}%</b>
        <button class="reset" [disabled]="zoom() === 100" (click)="setZoom(100)" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>
      <div class="slider-row">
        <span>Giro</span>
        <app-slider [min]="-180" [max]="180" [ngModel]="deg()" (ngModelChange)="setDeg($event)" />
        <b>{{ deg() }}°</b>
        <button class="reset" [disabled]="deg() === 0" (click)="setDeg(0)" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>

      @if (m.kind === 'video') {
        <div class="label"><i class="bi bi-clock-history"></i> Tiempo del vídeo en {{ store.isPost() ? 'el post' : 'la historia' }}</div>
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
          <span><i class="sw play"></i> se reproduce</span><span><i class="sw hold"></i> pausa</span><span><i class="sw still"></i> quieto</span>
        </div>

        <div class="sub">Si dura menos que {{ store.isPost() ? 'el post' : 'la historia' }}</div>
        <p-selectbutton
          [options]="fillOptions"
          optionLabel="label"
          optionValue="value"
          [allowEmpty]="false"
          [ngModel]="m.fill"
          (ngModelChange)="store.setFill(m.id, $event)"
          size="small"
        />
        @if (m.fill === 'stretch') {
          <p class="hint">Velocidad {{ rate().toFixed(2) }}× para ocupar todo el tiempo{{ rate() < 1 ? ' (más lento)' : rate() > 1 ? ' (más rápido)' : '' }}. El sonido cambia de tono.</p>
        }

        <div class="slider-row">
          <span>Empieza</span>
          <app-slider [min]="0" [max]="dur()" [step]="0.1" [ngModel]="m.offset" (ngModelChange)="store.setOffset(m.id, $event)" />
          <b>{{ m.offset.toFixed(1) }} s</b>
          <button class="reset" [disabled]="m.offset === 0" (click)="store.setOffset(m.id, 0)" aria-label="Restablecer">
            <i class="bi bi-arrow-counterclockwise"></i>
          </button>
        </div>

        <div class="sub between">
          <span>Pausas</span>
          <button class="link add" (click)="store.addHold(m.id)"><i class="bi bi-pause-circle"></i> Añadir pausa</button>
        </div>
        @for (h of m.holds; track $index; let i = $index) {
          <div class="range-row">
            <app-slider
              [range]="true"
              [min]="0"
              [max]="dur()"
              [step]="0.1"
              [ngModel]="[clampT(h[0]), clampT(h[1])]"
              (ngModelChange)="store.setHold(m.id, i, $event[0], $event[1])"
            />
            <span class="range-text">{{ clampT(h[0]).toFixed(1) }}–{{ clampT(h[1]).toFixed(1) }} s</span>
            <p-button icon="bi bi-x-lg" [text]="true" [rounded]="true" severity="secondary" size="small" (onClick)="store.removeHold(m.id, i)" ariaLabel="Quitar pausa" />
          </div>
        } @empty {
          <p class="hint">Sin pausas. Una pausa deja el vídeo quieto unos segundos y luego sigue.</p>
        }
      }

      @if (store.isVideo()) {
        <div class="label between">
          <span><i class="bi bi-bezier2"></i> Movimiento del encuadre</span>
          @if (m.keyframes.length) {
            <button class="link" (click)="store.clearKeyframes(m.id)">Quitar movimiento</button>
          }
        </div>
        <div class="kf-track" (click)="seekTrack($event)">
          @for (k of m.keyframes; track $index) {
            <button
              class="kf"
              [class.on]="kfNow() === k"
              [style.left.%]="(k.t / dur()) * 100"
              (click)="$event.stopPropagation(); goTo(k.t)"
              [attr.aria-label]="'Punto en ' + k.t.toFixed(1) + ' s'"
            ></button>
          }
          <span class="head" [style.left.%]="(store.time() / dur()) * 100"></span>
        </div>
        <div class="tools kf-tools">
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, -1)" aria-label="Punto anterior">
            <i class="bi bi-chevron-bar-left"></i>
          </button>
          @if (kfNow()) {
            <button class="tool row" (click)="store.removeKeyframe(m.id)"><i class="bi bi-dash-circle"></i><span>Borrar punto</span></button>
          } @else {
            <button class="tool row" (click)="store.addKeyframe(m.id)"><i class="bi bi-plus-circle"></i><span>Punto en {{ store.time().toFixed(1) }} s</span></button>
          }
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, 1)" aria-label="Punto siguiente">
            <i class="bi bi-chevron-bar-right"></i>
          </button>
        </div>
        @if (m.keyframes.length > 1) {
          <p-selectbutton
            [options]="easeOptions"
            optionLabel="label"
            optionValue="value"
            [allowEmpty]="false"
            [ngModel]="m.ease"
            (ngModelChange)="store.setEase(m.id, $event)"
            size="small"
          />
        }
        <p class="hint">
          @if (m.keyframes.length) {
            Mueve el tiempo y vuelve a encuadrar con los dedos: se guarda un punto en ese instante. Entre puntos, el zoom y la
            posición se desplazan solos.
          } @else {
            Añade un punto con el encuadre actual, avanza el tiempo y vuelve a encuadrar: la imagen irá de un encuadre a otro
            con una curva suave.
          }
        </p>
      }

      <div class="label">Ajustes de color</div>
      <div class="chips">
        @for (p of presets; track p.id) {
          <button class="chip" [class.active]="isPreset(m.adjust, p.adjust)" (click)="store.setAdjust(m.id, p.adjust)">{{ p.label }}</button>
        }
      </div>
      @for (s of adjSliders; track s.key) {
        <div class="slider-row">
          <span>{{ s.label }}</span>
          <app-slider [min]="-100" [max]="100" [ngModel]="adj()[s.key]" (ngModelChange)="setAdj(m.id, s.key, $event)" />
          <b>{{ adj()[s.key] > 0 ? '+' : '' }}{{ adj()[s.key] }}</b>
          <button class="reset" [disabled]="!adj()[s.key]" (click)="setAdj(m.id, s.key, 0)" aria-label="Restablecer">
            <i class="bi bi-arrow-counterclockwise"></i>
          </button>
        </div>
      }
      <div class="tools two">
        <button class="tool row" [class.active]="adj().bw" (click)="store.setAdjust(m.id, { bw: !adj().bw })">
          <i class="bi bi-circle-half"></i><span>Blanco y negro</span>
        </button>
        <button class="tool row" [disabled]="neutral()" (click)="store.setAdjust(m.id, noAdjust)">
          <i class="bi bi-arrow-counterclockwise"></i><span>Quitar ajustes</span>
        </button>
      </div>

      <div class="label">Imagen</div>
      <div class="tools">
        <button class="tool" (click)="store.rotate90(m.id)"><i class="bi bi-arrow-clockwise"></i><span>Girar 90°</span></button>
        <button class="tool" (click)="store.fitInside(m.id)"><i class="bi bi-fullscreen-exit"></i><span>Encajar</span></button>
        <button class="tool" (click)="store.resetTransform(m.id)"><i class="bi bi-arrows-fullscreen"></i><span>Rellenar</span></button>
      </div>

      <div class="label">Posición en el collage · {{ index() + 1 }} de {{ store.media().length }}</div>
      <div class="tools two">
        <button class="tool row" [disabled]="index() === 0" (click)="store.move(m.id, -1)">
          <i class="bi bi-arrow-left"></i><span>Mover antes</span>
        </button>
        <button class="tool row" [disabled]="index() === store.media().length - 1" (click)="store.move(m.id, 1)">
          <span>Mover después</span><i class="bi bi-arrow-right"></i>
        </button>
      </div>
      <p class="hint">También puedes mantener pulsada la celda y arrastrarla encima de otra.</p>
      <button class="tool row" (click)="store.openOrganizer(m.id)">
        <i class="bi bi-grid-3x3-gap"></i><span>Pasar a {{ store.isPost() ? 'otro post' : 'otra historia' }}…</span>
      </button>

      <div class="label">Archivo</div>
      <div class="tools two">
        <button class="tool row" (click)="replace.click()"><i class="bi bi-file-earmark-image"></i><span>Reemplazar</span></button>
        <button class="tool row danger" (click)="store.removeMedia(m.id)"><i class="bi bi-trash3"></i><span>Quitar</span></button>
      </div>
      <input #replace type="file" accept="image/*,video/*" hidden (change)="onReplace(m.id, replace)" />
    } @else {
      <div class="empty">
        <i class="bi bi-hand-index"></i>
        <p>Toca una foto o un vídeo del collage para ajustarlo: recorte, zoom, giro, posición…</p>
      </div>
    }
  `,
  styleUrl: './panels.scss',
})
export class CellPanel {
  readonly store = inject(EditorStore);
  readonly fmt = fmtTime;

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

  readonly presets = ADJUST_PRESETS;
  readonly noAdjust = NO_ADJUST;
  readonly adjSliders: { key: 'brightness' | 'contrast' | 'saturation' | 'warmth'; label: string }[] = [
    { key: 'brightness', label: 'Brillo' },
    { key: 'contrast', label: 'Contraste' },
    { key: 'saturation', label: 'Saturación' },
    { key: 'warmth', label: 'Calidez' },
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
    { label: 'Curva suave', value: 'smooth' },
    { label: 'Lineal', value: 'linear' },
  ];
  readonly deg = computed(() => {
    const r = this.cur()?.rotation ?? 0;
    let d = Math.round((r * 180) / Math.PI) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  });

  readonly fillOptions: { label: string; value: FillMode }[] = [
    { label: 'Congelar', value: 'freeze' },
    { label: 'Repetir', value: 'loop' },
    { label: 'Ajustar velocidad', value: 'stretch' },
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

  onReplace(id: string, input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = '';
    if (f) this.store.replaceMedia(id, f);
  }
}
