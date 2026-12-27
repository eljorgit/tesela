import { TranslatePipe } from '@ngx-translate/core';
import { lang, tr, shownText } from '../../../core/i18n';
import { Component, computed, inject, signal } from '@angular/core';
import { EditorStore } from '../../../core/editor-store';
import { customText, holderDef, holderThumb, realThumb, stickerDef, svgWithTexts, thumbUrl } from '../../../core/decor';
import { Sticker, TextItem } from '../../../core/models';

type Row =
  | { key: string; kind: 'text'; id: string; t: TextItem; name: string; hidden: boolean }
  | { key: string; kind: 'sticker'; id: string; s: Sticker; name: string; thumb: string; hidden: boolean; slots: Slot[] };
interface Slot {
  key: string;
  holderId: string;
  slot: number;
  mediaId: string;
  thumb: string;
}
type Drag =
  | { what: 'row'; row: Row }
  | { what: 'slot'; slot: Slot }
  | { what: 'cell'; mediaId: string; thumb: string };

/**
 * Capas: todo lo que hay encima del collage (de delante a atrás) y, debajo, el collage.
 * Se ordenan arrastrando, se ocultan con el ojo, las fotos entran y salen de los marcos y
 * se pueden soltar en el lienzo para colocarlas.
 */
@Component({
  selector: 'app-layers',
  imports: [TranslatePipe],
  template: `
    <div class="layers" [class.dragging]="!!drag()">
      @for (r of rows(); track r.key) {
        <div
          class="layer"
          [attr.data-layer]="r.key"
          [class.active]="isActive(r)"
          [class.off]="r.hidden"
          [class.drop-before]="target()?.key === r.key && target()?.pos === 'before'"
          [class.drop-after]="target()?.key === r.key && target()?.pos === 'after'"
          [class.drop-in]="target()?.key === r.key && target()?.pos === 'in'"
          (click)="select(r)"
          (contextmenu)="openMenu($event, { row: r })"
          (pointerdown)="start($event, { what: 'row', row: r })"
        >
          <span class="grip" [title]="'LAYERS.DRAG' | translate"><i class="bi bi-grip-vertical"></i></span>
          @if (r.kind === 'text') {
            <span class="th txt">{{ glyph(r.t) }}</span>
          } @else {
            <span class="th"><img draggable="false" [src]="r.thumb" alt="" /></span>
          }
          <!-- El nombre es el botón de la fila (el ojo va aparte: no se anidan controles). -->
          <span class="name" tabindex="0" role="button" [attr.aria-pressed]="isActive(r)" (keydown)="rowKey($event)">{{ r.name }}</span>
          <button class="eye" (click)="$event.stopPropagation(); toggle(r)" [attr.aria-label]="(r.hidden ? tr('LAYERS.SHOW') : tr('LAYERS.HIDE')) + ': ' + tr(r.name)" [title]="(r.hidden ? tr('LAYERS.SHOW') : tr('LAYERS.HIDE'))">
            <i [class]="r.hidden ? 'bi bi-eye-slash' : 'bi bi-eye'"></i>
          </button>
        </div>
        @if (r.kind === 'sticker') {
          @for (sl of r.slots; track sl.key) {
            <div class="layer child" tabindex="0" role="button" (keydown)="rowKey($event)" [attr.data-layer]="sl.key" (click)="select(r)" (pointerdown)="start($event, { what: 'slot', slot: sl })">
              <span class="grip" [title]="'LAYERS.DRAG_TO_TAKE_IT_OUT_OF' | translate"><i class="bi bi-grip-vertical"></i></span>
              <span class="th"><img draggable="false" [src]="sl.thumb" alt="" /></span>
              <span class="name">{{ r.slots.length > 1 ? ('COMMON.SLOT' | translate: { p1: sl.slot + 1 }) : ('LAYERS.INSIDE_THE_FRAME' | translate) }}</span>
            </div>
          }
        }
      }
      <div
        class="layer group" tabindex="0" role="button" (keydown)="rowKey($event)"
        data-layer="collage"
        [class.drop-in]="target()?.key === 'collage'"
        (click)="openCells.set(!openCells())"
      >
        <span class="grip"><i [class]="openCells() ? 'bi bi-chevron-down' : 'bi bi-chevron-right'"></i></span>
        <span class="th"><i class="bi bi-grid-1x2"></i></span>
        <span class="name">{{ store.parked().length ? ((store.parked().length === 1 ? 'LAYERS.COLLAGE_HIDDEN' : 'LAYERS.COLLAGE_HIDDEN_2') | translate: { p1: store.media().length, p2: store.parked().length }) : 'Collage · ' + store.media().length }}</span>
      </div>
      @if (openCells()) {
        @for (m of store.media(); track m.id; let i = $index) {
          <div
            class="layer child cellrow"
            [attr.data-layer]="'c:' + m.id"
            [class.drop-in]="target()?.key === 'c:' + m.id && target()?.pos === 'in'"
            [class.drop-before]="target()?.key === 'c:' + m.id && target()?.pos === 'before'"
            [class.drop-after]="target()?.key === 'c:' + m.id && target()?.pos === 'after'"
            [class.active]="store.selectedId() === m.id" (click)="selectCell(m.id)" (contextmenu)="openMenu($event, { cell: m.id })" (pointerdown)="start($event, { what: 'cell', mediaId: m.id, thumb: m.thumb })">
            <span class="grip" [title]="'LAYERS.DRAG_ABOVE_THE_LAYERS_ONTO_A' | translate"><i class="bi bi-grip-vertical"></i></span>
            <span class="th" [class.photo]="!m.frameOf"><img draggable="false" [src]="m.thumb" alt="" /></span>
            <span class="name" tabindex="0" role="button" [attr.aria-pressed]="store.selectedId() === m.id" (keydown)="rowKey($event)">{{ m.frameOf ? m.name : tr(m.kind === 'video' ? 'COMMON.VIDEO' : 'COMMON.PHOTO_2') + ' ' + (i + 1) }}</span>
            @if (store.media().length > 1) {
              <button class="eye" (click)="$event.stopPropagation(); store.hideCell(m.id)" [attr.aria-label]="tr('LAYERS.HIDE') + ': ' + (m.frameOf ? tr(m.name) : (m.kind === 'video' ? tr('COMMON.VIDEO') : tr('COMMON.PHOTO_2')) + ' ' + (i + 1))" [title]="'LAYERS.HIDE_THE_COLLAGE_GETS_ONE_PHOTO' | translate"><i class="bi bi-eye"></i></button>
            }
          </div>
        }
        @for (p of parkedThumbs(); track p.id) {
          <div class="layer child cellrow off">
            <span class="grip"></span>
            <span class="th photo"><img draggable="false" [src]="p.thumb" alt="" /></span>
            <span class="name">{{ 'LAYERS.HIDDEN' | translate }}</span>
            <button class="eye" (click)="$event.stopPropagation(); store.showCell(p.id)" [attr.aria-label]="tr('LAYERS.SHOW') + ': ' + tr('LAYERS.HIDDEN') + ' ' + ($index + 1)" [title]="'LAYERS.SHOW' | translate"><i class="bi bi-eye-slash"></i></button>
          </div>
        }
      }
      <p class="hint">{{ 'LAYERS.DRAG_TO_REORDER_ONTO_A_FRAME' | translate }}</p>
    </div>
    @if (menu(); as mn) {
      <div class="ctx-back" (click)="menu.set(null)" (contextmenu)="$event.preventDefault(); menu.set(null)"></div>
      <div class="ctx" [style.left.px]="mn.x" [style.top.px]="mn.y">
        @if (mn.row; as r) {
          <button (click)="act('front')"><i class="bi bi-front"></i> {{ 'LAYERS.BRING_TO_FRONT' | translate }}</button>
          <button (click)="act('up')"><i class="bi bi-arrow-up"></i> {{ 'LAYERS.FORWARD' | translate }}</button>
          <button (click)="act('down')"><i class="bi bi-arrow-down"></i> {{ 'LAYERS.BACKWARD' | translate }}</button>
          <button (click)="act('back')"><i class="bi bi-back"></i> {{ 'LAYERS.SEND_TO_BACK' | translate }}</button>
          <hr />
          <button (click)="act('hide')"><i [class]="r.hidden ? 'bi bi-eye' : 'bi bi-eye-slash'"></i> {{ r.hidden ? ('LAYERS.SHOW' | translate) : ('LAYERS.HIDE' | translate) }}</button>
          @if (r.kind === 'sticker' && !r.s.kind) {
            <button (click)="act('retouch')"><i class="bi bi-magic"></i> {{ 'LAYERS.RETOUCH_REMOVE_BACKGROUND_ERASE' | translate }}</button>
          }
          <button (click)="act('dup')"><i class="bi bi-copy"></i> {{ 'COMMON.DUPLICATE' | translate }}</button>
          <button class="danger" (click)="act('del')"><i class="bi bi-trash3"></i> {{ 'LAYERS.DELETE' | translate }}</button>
        } @else {
          @if (!isFrameCell(mn.cell)) {
            <button (click)="act('cellRetouch')"><i class="bi bi-magic"></i> {{ 'LAYERS.RETOUCH_REMOVE_BACKGROUND_ERASE' | translate }}</button>
          }
          <button (click)="act('cellTop')"><i class="bi bi-layers"></i> {{ 'LAYERS.PUT_ON_TOP_OF_THE_COLLAGE' | translate }}</button>
          @if (store.media().length > 1) {
            <button (click)="act('cellHide')"><i class="bi bi-eye-slash"></i> {{ 'LAYERS.HIDE' | translate }}</button>
          }
          <hr />
          <button class="danger" (click)="act('cellDel')"><i class="bi bi-trash3"></i> {{ 'COMMON.REMOVE_FROM_COLLAGE' | translate }}</button>
        }
      </div>
    }
    @if (drag(); as d) {
      <div class="ghost" [style.left.px]="pos().x" [style.top.px]="pos().y">
        @if (d.what === 'row' && d.row.kind === 'text') {
          <span class="txt">{{ glyph(d.row.t) }}</span>
        } @else {
          <img draggable="false" [src]="d.what === 'row' && d.row.kind === 'sticker' ? d.row.thumb : d.what === 'slot' ? d.slot.thumb : d.what === 'cell' ? d.thumb : ''" alt="" />
        }
      </div>
    }
  `,
  styles: `
    .layers {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .layer {
      touch-action: pan-y;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 5px 6px;
      border-radius: 10px;
      border: 1px solid transparent;
      cursor: pointer;
      position: relative;
      user-select: none;
    }
    .layer:hover {
      background: rgba(255, 255, 255, 0.04);
    }
    .layer.active {
      border-color: var(--text);
      background: rgba(255, 255, 255, 0.06);
    }
    .layer.off .th,
    .name:focus-visible {
      outline: 2px solid #f4f4f5;
    }
    .layer.off .name {
      color: #a1a1aa;
      font-style: italic;
    }
    .layer.child {
      margin-left: 26px;
      border-left: 2px solid var(--line);
      border-radius: 0 10px 10px 0;
    }
    .layer.group {
      margin-top: 6px;
      border-top: 1px solid var(--line);
      border-radius: 0;
      padding-top: 10px;
    }
    .layer.drop-before::before,
    .layer.drop-after::after {
      content: '';
      position: absolute;
      left: 0;
      right: 0;
      height: 2px;
      background: #3b82f6;
      border-radius: 2px;
    }
    .layer.drop-before::before {
      top: -3px;
    }
    .layer.drop-after::after {
      bottom: -3px;
    }
    .layer.drop-in {
      border-color: #3b82f6;
      background: rgba(59, 130, 246, 0.12);
    }
    .grip {
      color: var(--muted);
      cursor: grab;
      padding: 6px 2px;
      font-size: 16px;
    }
    .th {
      width: 40px;
      height: 40px;
      flex: none;
      border-radius: 8px;
      background: #f4f4f5;
      display: grid;
      place-items: center;
      overflow: hidden;
      color: #09090b;
    }
    .th img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      padding: 3px;
    }
    .th.photo img {
      object-fit: cover;
      padding: 0;
    }
    .th i {
      font-size: 18px;
    }
    .txt {
      font-size: 18px;
      font-weight: 700;
      overflow: hidden;
      white-space: nowrap;
      max-width: 40px;
      text-overflow: clip;
    }
    .name {
      flex: 1;
      padding: 6px 4px;
      border-radius: 6px;
      outline-offset: 2px;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 13.5px;
    }
    .eye {
      border: 0;
      background: transparent;
      color: var(--text);
      font-size: 17px;
      padding: 6px 8px;
      border-radius: 8px;
      cursor: pointer;
    }
    .eye:hover {
      background: rgba(255, 255, 255, 0.08);
    }
    .cells {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px 0 4px 30px;
    }
    .cell {
      width: 46px;
      height: 46px;
      border-radius: 8px;
      overflow: hidden;
      touch-action: none;
      cursor: grab;
      border: 1px solid var(--line);
    }
    .cell {
      position: relative;
    }
    .cell.off img {
      opacity: 0.35;
    }
    .ceye {
      position: absolute;
      right: 2px;
      bottom: 2px;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 0;
      background: rgba(0, 0, 0, 0.65);
      color: #fff;
      font-size: 12px;
      display: grid;
      place-items: center;
      cursor: pointer;
      padding: 0;
    }
    .cell img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .hint {
      font-size: 12px;
      color: var(--muted);
      margin: 8px 0 0;
      line-height: 1.45;
    }
    .ctx-back {
      position: fixed;
      inset: 0;
      z-index: 2500;
    }
    .ctx {
      position: fixed;
      z-index: 2501;
      min-width: 210px;
      background: #18181b;
      border: 1px solid #27272a;
      border-radius: 12px;
      padding: 6px;
      box-shadow: 0 12px 40px rgba(0, 0, 0, 0.55);
      display: flex;
      flex-direction: column;
    }
    .ctx button {
      display: flex;
      gap: 10px;
      align-items: center;
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: 13.5px;
      padding: 8px 10px;
      border-radius: 8px;
      cursor: pointer;
      text-align: left;
    }
    .ctx button:hover {
      background: #27272a;
    }
    .ctx button.danger {
      color: #ff8a8a;
    }
    .ctx hr {
      border: 0;
      border-top: 1px solid #27272a;
      margin: 4px 0;
    }
    .ghost {
      position: fixed;
      z-index: 3000;
      width: 54px;
      height: 54px;
      margin: -27px 0 0 -27px;
      border-radius: 10px;
      background: #f4f4f5;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
      pointer-events: none;
      display: grid;
      place-items: center;
      overflow: hidden;
      color: #09090b;
    }
    .ghost img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      padding: 4px;
    }
  `,
})
export class Layers {
  readonly tr = tr;
  readonly store = inject(EditorStore);
  readonly openCells = signal(true);
  readonly drag = signal<Drag | null>(null);
  readonly pos = signal({ x: 0, y: 0 });
  readonly target = signal<{ key: string; pos: 'before' | 'after' | 'in' } | null>(null);

  readonly parkedThumbs = computed(() => {
    this.store.version();
    return this.store.parked().map((p) => ({ id: p.id, thumb: this.store.mediaById(p.id)?.thumb ?? '' }));
  });

  readonly rows = computed<Row[]>(() => {
    this.store.version();
    const texts: Row[] = [...this.store.texts()].reverse().map((t) => ({
      key: 't:' + t.id,
      kind: 'text',
      id: t.id,
      t,
      name: shownText(t.text).split('\n')[0] || '…',
      hidden: !!t.hidden,
    }));
    const stickers: Row[] = [...this.store.stickers()].filter((s) => !s.cell).reverse().map((s) => {
      const slots: Slot[] = [];
      if (s.kind === 'holder') {
        const ids = [s.mediaId, ...(s.extra ?? []).map((e) => e.mediaId)];
        ids.forEach((mid, i) => {
          if (!mid) return;
          const m = this.store.mediaById(mid);
          slots.push({ key: `h:${s.id}:${i}`, holderId: s.id, slot: i, mediaId: mid, thumb: m?.thumb ?? '' });
        });
      }
      return { key: 's:' + s.id, kind: 'sticker', id: s.id, s, name: this.nameOf(s), thumb: this.thumbOf(s), hidden: !!s.hidden, slots };
    });
    // En el mismo orden en que se dibujan: la de más delante, arriba.
    const rank = this.store.zRank();
    return [...stickers, ...texts].sort((p, q) => (rank.get(q.id) ?? 0) - (rank.get(p.id) ?? 0));
  });

  glyph(t: TextItem) {
    const first = [...t.text.trim()][0] ?? 'T';
    return /\p{Extended_Pictographic}/u.test(first) ? first : 'T';
  }

  private nameOf(s: Sticker) {
    if (s.kind === 'deco') return customText(s.texts) ?? stickerDef(s.decoId!)?.label ?? tr('COMMON.STICKER');
    if (s.kind === 'holder') return holderDef(s.decoId!)?.label ?? tr('COMMON.FRAME');
    if (s.cut) return tr('COMMON.CUT_OUT_PHOTO');
    return tr(this.store.mediaById(s.mediaId)?.kind === 'video' ? 'COMMON.VIDEO' : 'COMMON.PHOTO_2');
  }

  /** Miniaturas de pegatinas con texto, pintadas con sus letras y su texto (llegan un poco después). */
  readonly realThumbs = signal<Record<string, string>>({});
  private realAsked = new Set<string>();
  private realOf(s: Sticker): string | null {
    if (s.kind !== 'deco' || !s.decoId || !/<text/.test(stickerDef(s.decoId)?.svg ?? '')) return null;
    const o = { color: s.color ?? null, color2: s.color2 ?? null, texts: s.texts ?? null };
    const key = s.decoId + '|' + JSON.stringify(o) + '|' + lang();
    const got = this.realThumbs()[key];
    if (got) return got;
    if (!this.realAsked.has(key)) {
      this.realAsked.add(key);
      void realThumb('sticker', s.decoId, o).then((url) => (url ? this.realThumbs.update((r) => ({ ...r, [key]: url })) : this.realAsked.delete(key)));
    }
    return null;
  }

  private thumbOf(s: Sticker): string {
    const real = this.realOf(s);
    if (real) return real;
    if (s.kind === 'deco') return thumbUrl(svgWithTexts(stickerDef(s.decoId!)?.svg ?? '', s.texts));
    if (s.kind === 'holder') {
      const h = holderDef(s.decoId!);
      return h ? holderThumb(h) : '';
    }
    const m = this.store.mediaById(s.mediaId);
    const el = s.cut && m?.cutoutEl ? m.cutoutEl : m?.el;
    return (el as HTMLImageElement | undefined)?.src ?? m?.thumb ?? '';
  }

  isActive(r: Row) {
    return r.kind === 'text' ? this.store.selectedTextId() === r.id : this.store.selectedStickerId() === r.id;
  }

  private dragEnd = 0;

  // ---- Menú del clic derecho ----
  readonly menu = signal<{ x: number; y: number; row?: Row; cell?: string } | null>(null);

  openMenu(e: MouseEvent, t: { row?: Row; cell?: string }) {
    e.preventDefault();
    e.stopPropagation();
    this.menu.set({ x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - 320), ...t });
  }

  act(a: string) {
    const m = this.menu();
    this.menu.set(null);
    if (!m) return;
    const st = this.store;
    if (m.cell) {
      if (a === 'cellRetouch') {
        st.select(m.cell);
        st.request('cut', m.cell);
      } else if (a === 'cellTop') st.cellToLayer(m.cell);
      else if (a === 'cellHide') st.hideCell(m.cell);
      else if (a === 'cellDel') st.removeMedia(m.cell);
      return;
    }
    const r = m.row!;
    const text = r.kind === 'text';
    if (a === 'front') text ? st.textToEdge(r.id, true) : st.stickerToEdge(r.id, true);
    else if (a === 'back') text ? st.textToEdge(r.id, false) : st.stickerToEdge(r.id, false);
    else if (a === 'up') text ? st.reorderText(r.id, 1) : st.reorderSticker(r.id, 1);
    else if (a === 'down') text ? st.reorderText(r.id, -1) : st.reorderSticker(r.id, -1);
    else if (a === 'hide') st.setHidden(r.kind, r.id, !r.hidden);
    else if (a === 'retouch') {
      st.selectSticker(r.id);
      st.request('cut', r.id);
    } else if (a === 'dup') text ? st.duplicateText(r.id) : st.duplicateSticker(r.id);
    else if (a === 'del') text ? st.removeText(r.id) : st.removeSticker(r.id);
  }

  isFrameCell(id?: string) {
    return !!id && id.startsWith('frame:');
  }

  selectCell(id: string) {
    if (performance.now() - this.dragEnd < 300) return;
    this.store.select(id);
  }

  /** Teclado en una fila: Intro o Espacio la elige (como un clic); la tecla de menú abre sus opciones. */
  rowKey(e: KeyboardEvent) {
    const el = e.currentTarget as HTMLElement;
    if (e.target !== el) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.click();
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 24, clientY: r.bottom }));
    }
  }

  select(r: Row) {
    // El clic que llega al soltar un arrastre no cuenta.
    if (r.hidden || performance.now() - this.dragEnd < 300) return;
    if (r.kind === 'text') {
      this.store.selectText(r.id);
      this.store.revealText.update((v) => v + 1);
    }
    else this.store.selectSticker(r.id);
  }

  toggle(r: Row) {
    this.store.setHidden(r.kind, r.id, !r.hidden);
  }

  // ---- Arrastrar ----

  /**
   * Se arrastra la fila entera. Con ratón, en cuanto se mueve; con el dedo, tras mantenerla
   * pulsada un momento (así deslizar el panel sigue haciendo scroll).
   */
  start(e: PointerEvent, d: Drag) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.eye')) return;
    // Sin esto, el navegador arrastra la miniatura como imagen y cancela el gesto.
    if (e.pointerType !== 'touch') e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    const touch = e.pointerType === 'touch';
    const x0 = e.clientX;
    const y0 = e.clientY;
    let armed = !touch;
    let moved = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const block = (ev: TouchEvent) => ev.preventDefault();
    if (touch) {
      timer = setTimeout(() => {
        armed = true;
        el.setPointerCapture(e.pointerId);
        document.addEventListener('touchmove', block, { passive: false });
        navigator.vibrate?.(10);
        this.drag.set(d);
        this.pos.set({ x: x0, y: y0 });
      }, 280);
    } else {
      el.setPointerCapture(e.pointerId);
    }
    const move = (ev: PointerEvent) => {
      if (!armed) {
        // Con el dedo, moverse antes de tiempo es hacer scroll.
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 8) end();
        return;
      }
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      moved = true;
      this.drag.set(d);
      this.pos.set({ x: ev.clientX, y: ev.clientY });
      this.target.set(this.hit(ev.clientX, ev.clientY, d));
    };
    const up = () => {
      const wasDrag = armed && moved;
      end();
      if (wasDrag) {
        this.dragEnd = performance.now();
        // La última posición conocida (al cancelarse, el evento llega sin coordenadas).
        const p = this.pos();
        this.drop(p.x, p.y, d);
      }
      this.drag.set(null);
      this.target.set(null);
    };
    const end = () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('touchmove', block);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (!moved) this.drag.set(null);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  /** Dónde caería: antes o después de una capa, o dentro de un marco. */
  private hit(x: number, y: number, d: Drag): { key: string; pos: 'before' | 'after' | 'in' } | null {
    const el = document.elementsFromPoint(x, y).find((n) => (n as HTMLElement).dataset?.['layer']) as HTMLElement | undefined;
    if (!el) return null;
    const key = el.dataset['layer']!;
    // El collage: una foto suelta vuelve a él; las del collage se reordenan entre ellas.
    const loosePhoto = d.what === 'row' && d.row.kind === 'sticker' && (!d.row.s.kind || d.row.s.kind === 'holder');
    if (key === 'collage') return loosePhoto ? { key, pos: 'in' } : null;
    if (key.startsWith('c:')) {
      // Una foto encima de un marco del collage entra en su hueco.
      const photoish = d.what === 'slot' || (d.what === 'row' && d.row.kind === 'sticker' && !d.row.s.kind);
      if (key.startsWith('c:frame:') && photoish) return { key, pos: 'in' };
      if (!loosePhoto && d.what !== 'cell') return null;
      if (d.what === 'cell' && key === 'c:' + d.mediaId) return null;
      const r = el.getBoundingClientRect();
      return { key, pos: y < r.top + r.height / 2 ? 'before' : 'after' };
    }
    const row = this.rows().find((r) => r.key === key);
    if (!row) return null;
    const holder = row.kind === 'sticker' && row.s.kind === 'holder';
    const photo = d.what === 'slot' || d.what === 'cell' || (d.what === 'row' && d.row.kind === 'sticker' && !d.row.s.kind);
    if (holder && photo) return { key, pos: 'in' };
    // Una foto del collage entre las capas: sale del collage y queda encima, ahí.
    const fromCell = d.what === 'cell' && (row.kind === 'sticker' || row.kind === 'text');
    if (!fromCell && (d.what !== 'row' || d.row.kind !== row.kind || d.row.key === key)) return null;
    const r = el.getBoundingClientRect();
    return { key, pos: y < r.top + r.height / 2 ? 'before' : 'after' };
  }

  private drop(x: number, y: number, d: Drag) {
    // Al lienzo: se coloca ahí.
    const cv = document.querySelector('app-stage canvas') as HTMLCanvasElement | null;
    const cr = cv?.getBoundingClientRect();
    if (cr && x >= cr.left && x <= cr.right && y >= cr.top && y <= cr.bottom) {
      const fx = (x - cr.left) / cr.width;
      const fy = (y - cr.top) / cr.height;
      if (d.what === 'row') return this.store.placeLayer(d.row.kind, d.row.id, fx, fy);
      if (d.what === 'cell') {
        const id = this.store.cellToLayer(d.mediaId);
        if (id) this.store.placeLayer('sticker', id, fx, fy);
        return;
      }
      if (d.what === 'slot') {
        const id = this.store.detachSlot(d.slot.holderId, d.slot.slot);
        if (id) this.store.placeLayer('sticker', id, fx, fy);
        return;
      }
      return;
    }
    const t = this.target();
    if (!t) {
      // Una foto del collage arrastrada fuera de su grupo, a la zona de capas: sale del
      // collage y queda encima (en el centro), por delante de lo demás.
      if (d.what === 'cell' && this.overLayers(x, y) && !this.overCollage(x, y)) {
        this.store.cellToLayer(d.mediaId);
        return;
      }
      // Una foto sacada de un marco a la lista: queda suelta y oculta.
      if (d.what === 'slot' && !this.overRow(x, y, 'h:' + d.slot.holderId)) this.store.detachSlot(d.slot.holderId, d.slot.slot);
      return;
    }
    if (t.key === 'collage' || t.key.startsWith('c:')) {
      const media = this.store.media();
      let at = media.length;
      if (t.key.startsWith('c:')) {
        const i = media.findIndex((m) => 'c:' + m.id === t.key);
        at = t.pos === 'before' ? i : i + 1;
      }
      if (t.pos === 'in' && t.key.startsWith('c:frame:')) {
        const holderId = t.key.slice('c:frame:'.length);
        const hs = this.store.stickers().find((x) => x.id === holderId);
        const slot = hs ? this.freeSlot(hs) : 0;
        if (d.what === 'row') this.store.photoIntoHolder(d.row.id, holderId, slot);
        else if (d.what === 'slot') {
          const id = this.store.detachSlot(d.slot.holderId, d.slot.slot);
          if (id) this.store.photoIntoHolder(id, holderId, slot);
          else this.store.setHolderMedia(holderId, d.slot.mediaId, slot);
        }
        return;
      }
      if (d.what === 'row' && d.row.kind === 'sticker' && d.row.s.kind === 'holder') this.store.frameToCell(d.row.id, at);
      else if (d.what === 'row' && d.row.kind === 'sticker') this.store.layerToCell(d.row.id, at);
      else if (d.what === 'cell') {
        const from = media.findIndex((m) => m.id === d.mediaId);
        this.store.moveCell(d.mediaId, from < at ? at - 1 : at);
      }
      return;
    }
    const row = this.rows().find((r) => r.key === t.key);
    if (!row) return;
    if (t.pos === 'in' && row.kind === 'sticker') {
      const slot = this.freeSlot(row.s);
      if (d.what === 'row' && d.row.kind === 'sticker') this.store.photoIntoHolder(d.row.id, row.id, slot);
      else if (d.what === 'cell') this.store.setHolderMedia(row.id, d.mediaId, slot);
      else if (d.what === 'slot' && d.slot.holderId !== row.id) {
        const id = this.store.detachSlot(d.slot.holderId, d.slot.slot);
        if (id) this.store.photoIntoHolder(id, row.id, slot);
        else this.store.setHolderMedia(row.id, d.slot.mediaId, slot);
      }
      return;
    }
    if (d.what === 'cell') {
      // Junto a un texto: los textos van siempre arriba, así que queda la primera de las demás.
      if (row.kind === 'text') return void this.store.cellToLayer(d.mediaId);
      const at = this.store.stickers().findIndex((it) => it.id === row.id);
      this.store.cellToLayer(d.mediaId, t.pos === 'before' ? at + 1 : at);
      return;
    }
    if (d.what !== 'row') return;
    // La lista va de delante a atrás: «antes» en la lista es delante en el lienzo.
    this.store.layerNextTo(d.row.id, row.id, t.pos === 'before');
  }

  private overLayers(x: number, y: number) {
    return document.elementsFromPoint(x, y).some((n) => (n as HTMLElement).tagName === 'APP-LAYERS');
  }
  private overCollage(x: number, y: number) {
    return document.elementsFromPoint(x, y).some((n) => (n as HTMLElement).classList?.contains('cellrow') || (n as HTMLElement).classList?.contains('group'));
  }

  private overRow(x: number, y: number, prefix: string) {
    return document.elementsFromPoint(x, y).some((n) => ((n as HTMLElement).dataset?.['layer'] ?? '').startsWith(prefix));
  }

  /** El primer hueco libre del marco (o el primero, si están todos llenos). */
  private freeSlot(s: Sticker) {
    const n = 1 + (holderDef(s.decoId!)?.holes?.length ?? 0);
    const ids = [s.mediaId, ...Array.from({ length: n - 1 }, (_, i) => s.extra?.[i]?.mediaId ?? '')];
    const i = ids.findIndex((m) => !m);
    return i < 0 ? 0 : i;
  }
}
