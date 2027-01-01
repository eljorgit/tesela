import { TranslatePipe } from '@ngx-translate/core';
import { n1 } from '../../../core/format';
import { ChipSelect } from '../../../shared/chip-select';
import { Component, computed, inject } from '@angular/core';
import { Button } from 'primeng/button';
import { FormsModule } from '@angular/forms';
import { AppSlider } from '../../../shared/slider';
import { TemplatesSection } from './templates-section';
import { EditorStore } from '../../../core/editor-store';
import { Preset, computeLayout } from '../../../core/layout';
import { MAX_SLIDES, POST_RATIOS } from '../../../core/models';
import { CREATIVE, SHAPES, creativeCells, creativeSupports, maskPoly, polyToSvg } from '../../../core/shapes';
import { tr } from '../../../core/i18n';

const TW = 36;
const TH = 64;

@Component({
  selector: 'app-layout-panel',
  imports: [TranslatePipe, ChipSelect, Button, TemplatesSection, FormsModule, AppSlider],
  template: `
    <div class="label first">{{ 'COMMON.FORMAT' | translate }}</div>
    <!-- Historia o post se elige al empezar y no se cambia; en un post sí la proporción y las diapositivas. -->
    <div class="chips">
      @if (!store.isPost()) {
        <button class="chip active" disabled><i class="bi bi-phone"></i> {{ 'LAYOUT_PANEL.STORY_9_16' | translate }}</button>
      } @else {
        @for (r of postRatios; track r.value) {
          <button class="chip" [class.active]="store.format().ratio === r.value" [attr.aria-pressed]="store.format().ratio === r.value" (click)="store.setFormat({ kind: 'post', ratio: r.value })">
            {{ r.value === '1:1' ? 'Post 1:1' : 'Post ' + r.value }}
          </button>
        }
      }
    </div>
    @if (store.isPost()) {
      <div class="stepper">
        <span>{{ 'LAYOUT_PANEL.CAROUSEL_SLIDES' | translate }}</span>
        <button [attr.aria-label]="'COMMON.FEWER' | translate" [disabled]="store.slides() <= 1" (click)="store.setFormat({ slides: store.slides() - 1 })"><i class="bi bi-dash"></i></button>
        <b>{{ store.slides() }}</b>
        <button [attr.aria-label]="'COMMON.MORE' | translate" [disabled]="store.slides() >= maxSlides" (click)="store.setFormat({ slides: store.slides() + 1 })"><i class="bi bi-plus"></i></button>
      </div>
      @if (store.slides() > 1) {
        <p class="hint">{{ 'LAYOUT_PANEL.DASHED_LINES_SHOW_WHERE_EACH_SLIDE' | translate }}</p>
      }
    }

    <div class="label">{{ 'COMMON.SMART_FRAMING' | translate }}</div>
    <div class="tools wide-one">
      <!-- Se puede pulsar aunque aún se esté preparando: cada foto se encuadra en cuanto está lista. -->
      <button class="tool row" (click)="store.reframeAll()" [attr.aria-busy]="!!store.smartBusy()">
        <i [class]="store.smartBusy() ? 'bi bi-arrow-repeat spin' : 'bi bi-magic'"></i>
        <span>{{ store.smartBusy() === 'first' ? ('COMMON.GETTING_READY_FIRST_TIME_ONLY' | translate) : store.smartBusy() ? ('COMMON.SEARCHING' | translate: { p1: store.smartBusy() }) : ('LAYOUT_PANEL.FRAME_EVERYTHING' | translate) }}</span>
      </button>
    </div>
    <p class="hint">{{ 'LAYOUT_PANEL.FINDS_FACES_PEOPLE_AND_OBJECTS_IN' | translate }}</p>

    <div class="label">{{ 'LAYOUT_PANEL.SCENES' | translate }}</div>
    <div class="chips">
      @for (s of store.scenes(); track $index) {
        <button class="chip" [class.active]="store.editingScene() === $index" [attr.aria-pressed]="store.editingScene() === $index" (click)="store.selectScene($index)">
          {{ $index + 1 }} · {{ n1(s.start) }} s
        </button>
      }
      <button class="chip" (click)="store.addScene()"><i class="bi bi-plus-lg"></i> {{ 'LAYOUT_PANEL.ADD_SCENE' | translate }}</button>
    </div>
    @if (seg(); as s) {
      @if (store.editingScene() > 0) {
        <div class="slider-row">
          <span>{{ 'COMMON.STARTS' | translate }}</span>
          <app-slider #startSl [label]="'LAYOUT_PANEL.STARTS_SECONDS' | translate" [valueText]="secText" [min]="0" [max]="maxStart()" [step]="0.1" [ngModel]="s.start" (ngModelChange)="setStart($event, startSl)" />
          <b>{{ n1(s.start) }} s</b>
        </div>
        <div class="sub-label">{{ 'LAYOUT_PANEL.TRANSITION_IN' | translate }}</div>
        <app-chips [label]="'LAYOUT_PANEL.TRANSITION' | translate" [options]="transitions" [value]="s.transition" (valueChange)="store.updateScene(store.editingScene(), { transition: $event })" />
      }
      <div class="sub-label">{{ 'LAYOUT_PANEL.WHAT_SHOWS' | translate }}</div>
      <div class="focus-row">
        <button class="chip" [class.active]="!s.focus" [attr.aria-pressed]="!s.focus" (click)="store.updateScene(store.editingScene(), { focus: null })">
          <i class="bi bi-grid-1x2"></i> Collage
        </button>
        @for (m of store.media(); track m.id) {
          <button class="focus-thumb" [class.active]="s.focus === m.id" (click)="store.updateScene(store.editingScene(), { focus: m.id })" [attr.aria-pressed]="s.focus === m.id" [attr.aria-label]="tr(m.kind === 'video' ? 'LAYOUT_PANEL.ONLY_VIDEO' : 'LAYOUT_PANEL.ONLY_PHOTO') + ' ' + ($index + 1)">
            <img [src]="m.thumb" alt="" />
          </button>
        }
      </div>
      <button class="link danger-link" (click)="store.removeScene(store.editingScene())"><i class="bi bi-trash3"></i> {{ 'LAYOUT_PANEL.REMOVE_THIS_SCENE' | translate }}</button>
    } @else {
      @if (store.isPost()) {
        <p class="hint">
          {{ 'LAYOUT_PANEL.CHANGE_LAYOUT_DURING_THE_POST_FOR' | translate }}
        </p>
      } @else {
        <p class="hint">
          {{ 'LAYOUT_PANEL.CHANGE_LAYOUT_DURING_THE_STORY_FOR' | translate }}
        </p>
      }
    }

    @if (!seg()?.focus) {
    <div class="label">{{ 'LAYOUT_PANEL.LAYOUTS' | translate }}</div>
    <div class="presets grid" [style.--min.px]="box().min">
      @for (p of thumbs(); track p.preset.id) {
        <button
          class="preset"
          [class.active]="store.presetId() === p.preset.id"
          [attr.aria-pressed]="store.presetId() === p.preset.id"
          (click)="store.applyPreset(p.preset)"
          [attr.aria-label]="presetLabel(p, $index)"
        >
          <svg [attr.viewBox]="'0 0 ' + box().w + ' ' + box().h">
            @for (r of p.rects; track $index) {
              <rect [attr.x]="r.x" [attr.y]="r.y" [attr.width]="r.w" [attr.height]="r.h" rx="3" />
            }
            <!-- Los cortes de las diapositivas, por encima de las celdas -->
            @for (x of box().cuts; track $index) {
              <line class="cut" [attr.x1]="x" [attr.x2]="x" y1="0" [attr.y2]="box().h" />
            }
          </svg>
        </button>
      }
    </div>
    <!-- Siempre en su sitio (sin uso con un creativo): así la lista de abajo no salta al elegir uno. -->
    <label class="switch-row" [class.off]="!!store.creative()">
      <input type="checkbox" [checked]="store.freeDividers()" [disabled]="!!store.creative()" (change)="store.setFreeDividers($any($event.target).checked)" />
      <span>{{ 'LAYOUT_PANEL.MOVE_EACH_CELL_SEPARATELY' | translate }}</span>
    </label>
    <!-- Alto fijo de dos líneas: al elegir un diseño creativo el texto se acorta y la lista no debe saltar. -->
    <p class="hint" style="min-height: 2lh">
      @if (store.creative()) {
        {{ 'LAYOUT_PANEL.WITH_A_CREATIVE_LAYOUT_ITS_LINES' | translate }}
      } @else if (store.freeDividers()) {
          {{ 'LAYOUT_PANEL.EACH_LINE_SPLITS_INTO_PIECES_DRAG' | translate }}
        } @else {
          {{ 'LAYOUT_PANEL.DRAGGING_A_LINE_MOVES_IT_ALL' | translate }}
      }
    </p>

    @if (creatives().length) {
      <div class="label">{{ 'LAYOUT_PANEL.CREATIVE' | translate }}</div>
      <div class="presets grid" [style.--min.px]="box().min">
        @for (c of creatives(); track c.kind) {
          <button
            class="preset creative"
            [class.active]="store.creative()?.kind === c.kind"
            [attr.aria-pressed]="store.creative()?.kind === c.kind"
            (click)="store.applyCreative(c.kind)"
            [attr.aria-label]="c.label"
          >
            <svg [attr.viewBox]="'0 0 ' + box().w + ' ' + box().h">
              @for (p of c.polys; track $index) {
                <polygon [attr.points]="p" />
              }
            </svg>
            <span>{{ c.label }}</span>
          </button>
        }
      </div>
      @if (store.creative()) {
        <p class="hint">{{ 'LAYOUT_PANEL.TAP_IT_AGAIN_TO_GENERATE_ANOTHER' | translate }}</p>
      }
    }

    @if (!store.creative()) {
      <div class="label">{{ 'LAYOUT_PANEL.CELL_SHAPE' | translate }}</div>
      <div class="shapes">
        @for (sh of shapes; track sh.id) {
          <button class="shape" [class.active]="(store.style().shape ?? 'rect') === sh.id" [attr.aria-pressed]="(store.style().shape ?? 'rect') === sh.id" (click)="store.setShape(sh.id)">
            <svg viewBox="0 0 24 24" width="22" height="22"><polygon [attr.points]="sh.svg" /></svg>
            <span>{{ sh.label }}</span>
          </button>
        }
      </div>
    }

    @if (twoBlocks() && !store.creative()) {
      <div class="label">{{ 'COMMON.RATIO' | translate }}</div>
      <div class="chips">
        @for (r of ratios; track r.v) {
          <button class="chip" [class.active]="isRatio(r.v)" [attr.aria-pressed]="isRatio(r.v)" (click)="store.setRootRatio(r.v)">{{ r.label }}</button>
        }
      </div>
    }

    @if (!store.creative()) {
    <div class="actions">
      <p-button
        [label]="'LAYOUT_PANEL.ROTATE_LAYOUT' | translate"
        icon="bi bi-arrow-repeat"
        severity="secondary"
        size="small"
        [text]="true"
        (onClick)="store.rotateLayout()"
      />
      <p-button
        [label]="'LAYOUT_PANEL.EQUALIZE' | translate"
        icon="bi bi-distribute-vertical"
        severity="secondary"
        size="small"
        [text]="true"
        (onClick)="store.equalizeLayout()"
      />
    </div>
    }
    }
    <app-templates-section />

    <p class="hint">
      {{ 'LAYOUT_PANEL.DRAG_THE_WHITE_BARS_TO_RESIZE' | translate }}
    </p>
  `,
  styleUrl: './panels.scss',
})
export class LayoutPanel {
  readonly store = inject(EditorStore);
  readonly n1 = n1;
  readonly secText = (v: number) => `${n1(v ?? 0)} s`;
  readonly TW = TW;
  readonly TH = TH;
  readonly transitions = [
    { get label() { return tr('LAYOUT_PANEL.CUT'); }, value: 'cut' },
    { get label() { return tr('LAYOUT_PANEL.FADE'); }, value: 'fade' },
    { get label() { return tr('COMMON.MOTION'); }, value: 'morph' },
  ];
  /** Escena que se edita (null si la historia no tiene escenas). */
  readonly seg = computed(() => {
    this.store.version();
    const sc = this.store.scenes();
    return sc.length ? (sc[this.store.editingScene()] ?? null) : null;
  });
  /** Al pasar del límite, el tirador vuelve al valor que de verdad tiene la escena. */
  setStart(v: number, sl: { writeValue(v: number): void }) {
    this.store.updateScene(this.store.editingScene(), { start: v });
    setTimeout(() => {
      const now = this.seg()?.start;
      if (now !== undefined && Math.abs(now - v) > 1e-6) sl.writeValue(now);
    });
  }

  readonly maxStart = computed(() => Math.max(1, this.store.duration() - 0.5));
  readonly postRatios = POST_RATIOS;
  readonly maxSlides = MAX_SLIDES;

  /** Miniaturas en cuadrícula: el dibujo se escala al ancho de cada casilla (con la forma real). */
  readonly box = computed(() => {
    const B = this.store.base();
    const k = 200 / Math.max(B.w, B.h);
    const w = Math.round(B.w * k);
    const h = Math.round(B.h * k);
    const n = this.store.slides();
    const ar = B.w / B.h;
    // Casillas por fila: 4 para formatos verticales, menos cuanto más ancho (carruseles).
    // Ancho mínimo de cada casilla: así en un panel ancho caben más por fila.
    const min = ar >= 3.2 ? 260 : ar >= 1.7 ? 170 : ar > 1.05 ? 110 : 78;
    return { w, h, min, cuts: Array.from({ length: n - 1 }, (_, i) => ((i + 1) * w) / n) };
  });

  readonly ratios = [
    { v: 1 / 4, label: '25 / 75' },
    { v: 1 / 3, label: '33 / 67' },
    { v: 0.4, label: '40 / 60' },
    { v: 1 / 2, label: '50 / 50' },
    { v: 0.6, label: '60 / 40' },
    { v: 2 / 3, label: '67 / 33' },
    { v: 3 / 4, label: '75 / 25' },
  ];

  readonly thumbs = computed(() =>
    this.store.presets().map((preset: Preset) => ({
      preset,
      rects: computeLayout(preset.node, { x: 3, y: 3, w: this.box().w - 6, h: this.box().h - 6 }, 4).cells,
    })),
  );

  readonly shapes = SHAPES.map((sh) => ({
    ...sh,
    svg: polyToSvg(maskPoly(sh.id, { x: 2, y: 2, w: 20, h: 20 }) ?? [[3, 3], [21, 3], [21, 21], [3, 21]]),
  }));

  readonly tr = tr;
  /** «Diseño 3 · 4 huecos: 1 arriba, 3 abajo» sería ideal; al menos el número y cuántos huecos y filas tiene. */
  presetLabel(p: { rects: { x: number; y: number; w: number; h: number }[] }, i: number) {
    const rows = new Set(p.rects.map((r) => Math.round(r.y))).size;
    const cols = new Set(p.rects.map((r) => Math.round(r.x))).size;
    return `${tr('COMMON.LAYOUT')} ${i + 1} · ${p.rects.length} ${tr(p.rects.length === 1 ? 'LAYOUT_PANEL.SLOT' : 'LAYOUT_PANEL.SLOTS')} · ${rows} ${tr(rows === 1 ? 'LAYOUT_PANEL.ROW' : 'LAYOUT_PANEL.ROWS')} · ${cols} ${tr(cols === 1 ? 'LAYOUT_PANEL.COLUMN' : 'LAYOUT_PANEL.COLUMNS')}`;
  }

  readonly creatives = computed(() => {
    const n = this.store.media().length;
    const S = this.store.slides();
    return CREATIVE.filter((c) => creativeSupports(c.kind, n, S))
      .map((c) => {
        const cur = this.store.creative();
        const seed = cur?.kind === c.kind ? cur.seed : 1;
        const box = { x: 3, y: 3, w: this.box().w - 6, h: this.box().h - 6 };
        const cells = creativeCells({ kind: c.kind, seed }, n, box, 4, S);
        // Lo que manda es la foto más pequeña: cuanto más grande, mejor se ve el diseño.
        // (Con la primera variación siempre: así la tarjeta no cambia de sitio al pedir otra.)
        const first = seed === 1 ? cells : creativeCells({ kind: c.kind, seed: 1 }, n, box, 4, S);
        const minSide = Math.min(...first.map((g) => Math.min(g.w, g.h)));
        return { ...c, minSide, polys: cells.map((g) => polyToSvg(g.poly ?? [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]])) };
      })
      .sort((a, b) => b.minSide - a.minSide);
  });

  readonly twoBlocks = computed(() => {
    this.store.version();
    const l = this.store.layout();
    return l.kind === 'split' && l.children.length === 2;
  });

  isRatio(v: number) {
    this.store.version();
    const l = this.store.layout();
    return l.kind === 'split' && Math.abs(l.sizes[0] - v) < 0.005;
  }
}
