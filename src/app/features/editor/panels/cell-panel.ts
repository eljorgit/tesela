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
import { VideoFocus, labelEs } from '../../../core/smart-crop';
import { lang } from '../../../core/i18n';
import { SubjectPicker } from './subject-picker';
import { FillMode, cleanHolds, playSegments, playbackRate } from '../../../core/timing';
import { warmTouchCutout } from '../../../core/cutout';

@Component({
  selector: 'app-cell-panel',
  imports: [ChipSelect, CutoutPicker, TextPanel, FormsModule, Button, AppSlider, SubjectPicker],
  template: `
    @if (store.selectedSticker()) {
      <app-text-panel mode="layer" />
    } @else {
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
        <div class="label"><i class="bi bi-scissors"></i> Recortar vídeo · {{ n2(m.trimStart) }} s – {{ n2(m.trimEnd) }} s ({{ n2(r2(m.trimEnd) - r2(m.trimStart)) }} s)</div>
        <div class="trim">
        <app-slider
          label="Recortar vídeo"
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
        <b>{{ zoom() }}%</b>
        <button class="reset" [disabled]="zoom() === 100" (click)="setZoom(100)" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>
      <div class="slider-row">
        <span>Giro</span>
        <app-slider [min]="-180" [max]="180" [ngModel]="deg()" (ngModelChange)="setDeg($event)" />
        <b>{{ deg() }}°</b>
        <button class="reset" [disabled]="deg() === 0" (click)="setDeg(0)" aria-label="Restablecer"><i class="bi bi-arrow-counterclockwise"></i></button>
      </div>
      <div class="chips">
        <button class="chip" data-track="straighten" (click)="store.straighten(m.id)" title="Pone rectos el horizonte, los edificios…"><i class="bi bi-rulers"></i> Enderezar</button>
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
        <app-chips label="Si el vídeo dura menos" [options]="fillOptions" [value]="m.fill" (valueChange)="store.setFill(m.id, $event)" />
        @if (m.fill === 'stretch') {
          <p class="hint">Velocidad {{ rate().toFixed(2) }}× para ocupar todo el tiempo{{ rate() < 1 ? ' (más lento)' : rate() > 1 ? ' (más rápido)' : '' }}. El sonido cambia de tono.</p>
        }

        <div class="slider-row">
          <span>Empieza</span>
          <app-slider [min]="0" [max]="dur()" [step]="0.1" [valueText]="secText" [ngModel]="m.offset" (ngModelChange)="store.setOffset(m.id, $event)" />
          <b>{{ n1(m.offset) }} s</b>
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
              [label]="'Pausa ' + (i + 1)"
              [valueText]="secText"
              [range]="true"
              [min]="0"
              [max]="dur()"
              [step]="0.1"
              [ngModel]="[clampT(h[0]), clampT(h[1])]"
              (ngModelChange)="store.setHold(m.id, i, $event[0], $event[1])"
            />
            <span class="range-text">{{ n1(clampT(h[0])) }}–{{ n1(clampT(h[1])) }} s</span>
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
              [attr.aria-label]="'Punto en ' + n1(k.t) + ' s'"
            ></button>
          }
          <span class="head" [style.left.%]="(store.time() / dur()) * 100"></span>
        </div>
        <div class="tools kf-tools">
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, -1)" aria-label="Punto anterior">
            <i class="bi bi-chevron-bar-left"></i>
          </button>
          @if (kfNow()) {
            <button class="tool row" data-kf-toggle (click)="store.removeKeyframe(m.id); refocus('[data-kf-toggle]')"><i class="bi bi-dash-circle"></i><span>Borrar punto</span></button>
          } @else {
            <button class="tool row" data-kf-toggle (click)="store.addKeyframe(m.id); refocus('[data-kf-toggle]')"><i class="bi bi-plus-circle"></i><span>Punto en {{ n1(store.time()) }} s</span></button>
          }
          <button class="tool row" [disabled]="!m.keyframes.length" (click)="store.jumpKeyframe(m.id, 1)" aria-label="Punto siguiente">
            <i class="bi bi-chevron-bar-right"></i>
          </button>
        </div>
        @if (m.keyframes.length > 1) {
          <app-chips label="Movimiento" [options]="easeOptions" [value]="m.ease" (valueChange)="store.setEase(m.id, $event)" />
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

      @if (m.kind === 'image') {
        <div class="label">Fondo de la foto</div>
        <app-chips label="Fondo de la foto" [options]="cutOptions" [value]="!!m.bgRemoved" (valueChange)="setCut(m.id, $event)" [disabled]="!!store.cutting()" />
        <div class="chips" style="margin-top: 8px">
          @if (m.bgRemoved) {
            <button class="chip" (click)="openCut(m.id)"><i class="bi bi-hand-index"></i> Elegir qué recortar</button>
          }
          <button class="chip" (click)="cutToTop(m.id)" [disabled]="!!store.cutting()"><i class="bi bi-layers"></i> Poner encima, sin fondo</button>
        </div>
        <p class="hint">
          @if (store.cutting() === m.id) {
            <i class="bi bi-arrow-repeat spin"></i> Quitando el fondo…
          } @else {
            «Poner encima» saca lo recortado fuera de la cuadrícula: muévelo libremente, por ejemplo cruzando el corte entre dos diapositivas.
          }
        </p>
        <app-cutout-picker #cutPicker [(visible)]="cutOpen" [mediaId]="m.id" [target]="cutTarget()" (done)="onCutDone(m.id)" />
      }

      <div class="label">Encuadre inteligente</div>
      <div class="tools two">
        <button class="tool row" [class.active]="m.smart === true" [attr.aria-pressed]="m.smart === true" (click)="store.setSmart(m.id, m.smart !== true)">
          <i [class]="m.smart === true ? 'bi bi-bullseye' : 'bi bi-magic'"></i>
          <span>{{ m.smart === true ? 'Encuadrada (quitar)' : 'Encuadrar esta' }}</span>
        </button>
        @if (m.kind === 'video' && m.smart === true) {
          <button class="tool row" (click)="pickerOpen.set(true)" [disabled]="!!store.smartBusy()">
            <i class="bi bi-person-bounding-box"></i><span>Elegir a quién seguir</span>
          </button>
        }
      </div>
      @if (m.smart === true) {
        <p class="hint">
          @if (store.smartBusy()) {
            <i class="bi bi-arrow-repeat spin"></i> {{ store.smartBusy() === 'first' ? 'Preparando (solo la primera vez)…' : 'Buscando… ' + store.smartBusy() }}
          } @else {
            {{ smartText() }}
          }
        </p>
        @if (hasTrack()) {
          <div class="tools">
            <button class="tool row" [class.active]="m.follow !== false" [attr.aria-pressed]="m.follow !== false" (click)="store.setFollow(m.id, m.follow === false)">
              <i class="bi bi-crosshair"></i><span>{{ m.follow !== false ? 'Siguiendo al sujeto' : 'Seguir al sujeto' }}</span>
            </button>
          </div>
        }
      }
      <app-subject-picker [(visible)]="pickerOpen" [item]="m" />

      <div class="label">Ajustes de color</div>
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
          <button class="reset" [disabled]="!adj()[s.key]" (click)="setAdj(m.id, s.key, 0)" aria-label="Restablecer">
            <i class="bi bi-arrow-counterclockwise"></i>
          </button>
        </div>
      }
      <div class="tools two">
        <button class="tool row" [class.active]="adj().bw" [attr.aria-pressed]="adj().bw" (click)="store.setAdjust(m.id, { bw: !adj().bw })">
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
        <button class="tool row" data-replace (click)="pick(replace, remoteReplace(m.id))"><i class="bi bi-file-earmark-image"></i><span>Reemplazar</span></button>
        <button class="tool row danger" (click)="store.removeMedia(m.id)"><i class="bi bi-trash3"></i><span>Quitar</span></button>
      </div>
      <input #replace type="file" accept="image/*,video/*" hidden (change)="onReplace(m.id, replace)" />
    } @else {
      <div class="empty">
        <i class="bi bi-hand-index"></i>
        <p>Toca una foto o un vídeo del collage para ajustarlo: recorte, zoom, giro, posición…</p>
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
    { label: 'Con fondo', value: false },
    { label: 'Quitar el fondo', value: true, icon: 'bi-scissors' },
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
    if (f === undefined) return 'Pendiente de analizar.';
    if (!f) return 'No se ha podido analizar.';
    const en = lang() === 'en';
    if (f.kind === 'face') return 'Centrado en las caras.';
    if (f.kind === 'object') return `Centrado en: ${en ? f.label : labelEs(f.label)}.`;
    return 'Centrado en lo que más destaca.';
  });
  readonly hasTrack = computed(() => {
    this.store.version();
    const m = this.store.selected();
    return m?.kind === 'video' && !!(m.focus as VideoFocus | null | undefined)?.track?.length;
  });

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
