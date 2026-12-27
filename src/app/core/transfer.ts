/**
 * Pasar fotos y vídeos de un dispositivo a otro (por ejemplo, del móvil al iPad) sin
 * servidor propio: WebRTC de navegador a navegador con PeerJS. El servidor público de
 * PeerJS solo presenta a los dos dispositivos; los archivos van directos y cifrados.
 */
import type { DataConnection, Peer as PeerT } from 'peerjs';
import { lang, tr, TrError } from './i18n';

/** Parámetro de la URL que abre la pantalla de envío: https://…/?enviar=<id> (sin '#'). */
export const SEND_PARAM = 'enviar';
/** Los enlaces van en el idioma de la página; al leer se aceptan los dos. */
const SEND_PARAMS = ['enviar', 'send'];
const FETCH_PARAMS = ['recibir', 'receive'];
const param = (es: string, en: string) => (lang() === 'en' ? en : es);
const readParam = (names: string[]) => {
  const q = new URLSearchParams(location.search);
  for (const n of names) {
    const v = q.get(n);
    if (v) return v;
  }
  return null;
};

/** Id del dispositivo al que enviar, si la página se abrió desde un QR (también admite el formato antiguo con '#'). */
export function sendTarget(): string | null {
  const q = readParam(SEND_PARAMS);
  if (q) return q;
  const h = location.hash.split(`${SEND_PARAM}=`)[1];
  return h || null;
}

/** Parámetro de la URL que abre la pantalla para recibir lo exportado: https://…/?recibir=<id>. */
export const FETCH_PARAM = 'recibir';

/** Id del dispositivo que ofrece archivos exportados, si la página se abrió desde su QR. */
export function fetchTarget(): string | null {
  return readParam(FETCH_PARAMS);
}

/** Dirección de la pantalla principal (sin parámetros). */
export function homeUrl(): string {
  return location.origin + location.pathname;
}
/** Trozo por mensaje: 256 KB si el canal lo admite (antes 64 KB: cuatro veces más mensajes). */
const MAX_CHUNK = 256 * 1024;
const MIN_CHUNK = 16 * 1024;
const HIGH_WATER = 8 * 1024 * 1024;
const LOW_WATER = 2 * 1024 * 1024;

/** Cómo va el envío en curso: velocidad y si va directo por la wifi o a través de un servidor. */
export const link = { speed: 0, route: null as 'direct' | 'relay' | null };

/** Mira cada poco por dónde van los datos (directo o por un servidor intermedio, más lento). */
function watchRoute(conn: DataConnection) {
  link.route = null;
  link.speed = 0;
  const check = async () => {
    const pc = conn.peerConnection;
    if (!pc || pc.connectionState === 'closed') return false;
    try {
      const stats = await pc.getStats();
      let pair: { localCandidateId?: string; remoteCandidateId?: string } | null = null;
      stats.forEach((st) => {
        if (st.type === 'transport' && st.selectedCandidatePairId) pair = stats.get(st.selectedCandidatePairId) ?? pair;
      });
      if (!pair)
        stats.forEach((st) => {
          if (st.type === 'candidate-pair' && st.state === 'succeeded' && st.nominated) pair = st;
        });
      const p = pair as { localCandidateId?: string; remoteCandidateId?: string } | null;
      if (p) {
        const l = stats.get(p.localCandidateId ?? '');
        const rm = stats.get(p.remoteCandidateId ?? '');
        link.route = l?.candidateType === 'relay' || rm?.candidateType === 'relay' ? 'relay' : 'direct';
      }
    } catch {
      /* sin estadísticas */
    }
    return true;
  };
  const tick = async () => {
    if (!conn.open && conn.peerConnection?.connectionState === 'closed') return;
    if (await check()) setTimeout(tick, 2000);
  };
  setTimeout(tick, 500);
}

/** «quedan ~1 min · 5,2 MB/s · directa» */
export function fmtTransfer(eta: number | null): string {
  const parts = [tr(fmtEta(eta))];
  const es = lang() === 'es';
  if (link.speed > 0) parts.push(`${(link.speed / 1048576).toFixed(1).replace('.', es ? ',' : '.')}\u00a0MB/s`);
  if (link.route === 'relay') parts.push(tr('TRANSFER.THROUGH_A_SERVER_SLOWER'));
  else if (link.route === 'direct') parts.push(tr('TRANSFER.DIRECT_CONNECTION'));
  return parts.join(' · ');
}
const OPEN_TIMEOUT = 10000;

/** Calcula el tiempo restante con una velocidad media suavizada. */
export class Eta {
  private t0 = 0;
  private b0 = 0;
  private speed = 0; // bytes/s
  reset() {
    this.t0 = 0;
    this.speed = 0;
  }
  /** Devuelve los segundos que faltan, o null si aún no hay datos suficientes. */
  update(done: number, total: number): number | null {
    const now = performance.now();
    if (!this.t0) {
      this.t0 = now;
      this.b0 = done;
      return null;
    }
    const dt = (now - this.t0) / 1000;
    if (dt < 0.5) return this.speed ? (total - done) / this.speed : null;
    const inst = (done - this.b0) / dt;
    this.speed = this.speed ? this.speed * 0.7 + inst * 0.3 : inst;
    link.speed = this.speed;
    this.t0 = now;
    this.b0 = done;
    return this.speed > 0 ? Math.max(0, (total - done) / this.speed) : null;
  }
}

export function fmtEta(s: number | null): string {
  if (s === null || !isFinite(s)) return tr('COMMON.CALCULATING');
  if (s < 5) return tr('TRANSFER.ALMOST_DONE');
  if (s < 60) return tr('TRANSFER.S_LEFT', { p1: Math.ceil(s / 5) * 5 });
  // Los segundos se redondean a decenas; si llegan a 60, suman un minuto («~2 min», no «~1 min 60 s»).
  const t = Math.round(s / 10) * 10;
  const m = Math.floor(t / 60);
  const r = t % 60;
  return r ? tr('TRANSFER.MIN_S_LEFT', { p1: m, p2: r }) : tr(m === 1 ? 'TRANSFER.MIN_LEFT_ONE' : 'TRANSFER.MIN_LEFT', { p1: m });
}

const unavailable = () => tr('TRANSFER.THE_SERVICE_FOR_SENDING_FILES_BETWEEN');

type Ctrl =
  | { t: 'file'; name: string; mime: string; size: number; index: number; total: number; before: number; totalBytes: number; v?: number }
  | { t: 'end' }
  | { t: 'done' }
  /** El receptor confirma cada archivo recibido entero (para seguir donde se cortó). */
  | { t: 'got'; index: number }
  /** El receptor sabe recibir por varias conexiones a la vez (trozos con cabecera). */
  | { t: 'hi'; v: number };

/** Conexiones en paralelo además de la principal: una sola va limitada a ~3 MB/s por wifi. */
const LANES = 3;
/** Cabecera de cada trozo en el modo en paralelo: número de archivo y posición (12 bytes). */
const HEAD = 12;

/** Espera a que una conexión se abra (o falla a los `ms`). */
function opened(conn: DataConnection, ms: number) {
  return new Promise<DataConnection>((resolve, reject) => {
    if (conn.open) return resolve(conn);
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    conn.on('open', () => {
      clearTimeout(t);
      resolve(conn);
    });
    conn.on('error', () => {
      clearTimeout(t);
      reject(new Error('error'));
    });
  });
}

/** Abre las conexiones extra hacia `target`, ligadas a la principal. Las que no se abran a tiempo se ignoran. */
async function openLanes(peer: PeerT, target: string, main: DataConnection): Promise<DataConnection[]> {
  const tries = Array.from({ length: LANES }, () =>
    peer.connect(target, { reliable: true, serialization: 'raw', metadata: { lane: main.connectionId } }),
  );
  const res = await Promise.allSettled(tries.map((c) => opened(c, 6000)));
  const ok = res.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : []));
  tries.forEach((c) => {
    if (!ok.includes(c)) c.close();
  });
  main.on('close', () => ok.forEach((c) => c.close()));
  return ok;
}

/** Conexiones extra que llegan al que no inicia, esperando a su principal. */
const laneHub = new Map<string, { lanes: DataConnection[]; feed?: (d: unknown) => void; waiters: (() => void)[] }>();
function hubOf(id: string) {
  let h = laneHub.get(id);
  if (!h) laneHub.set(id, (h = { lanes: [], waiters: [] }));
  return h;
}
/** Si `conn` es una conexión extra, la guarda junto a su principal y devuelve true. */
function takeLane(conn: DataConnection): boolean {
  const id = (conn.metadata as { lane?: string } | undefined)?.lane;
  if (!id) return false;
  const h = hubOf(id);
  conn.on('data', (d) => h.feed?.(d));
  conn.on('open', () => {
    h.lanes.push(conn);
    h.waiters.splice(0).forEach((w) => w());
  });
  conn.on('close', () => {
    h.lanes = h.lanes.filter((c) => c !== conn);
  });
  return true;
}
/** Las conexiones extra de `main` que ya están abiertas (espera un poco a que lleguen). */
async function lanesOf(main: DataConnection, ms = 2500): Promise<DataConnection[]> {
  const h = hubOf(main.connectionId);
  const end = performance.now() + ms;
  while (h.lanes.length < LANES && performance.now() < end) {
    await new Promise<void>((r) => {
      h.waiters.push(r);
      setTimeout(r, 200);
    });
  }
  main.on('close', () => {
    h.lanes.forEach((c) => c.close());
    laneHub.delete(main.connectionId);
  });
  return [...h.lanes];
}

async function createPeer(id?: string): Promise<PeerT> {
  if (typeof RTCPeerConnection === 'undefined') throw new TrError('TRANSFER.THIS_BROWSER_DOES_NOT_ALLOW_DIRECT');
  const { Peer } = await import('peerjs');
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
    const timer = setTimeout(() => {
      peer.destroy();
      reject(new Error(unavailable()));
    }, OPEN_TIMEOUT);
    peer.on('open', () => {
      clearTimeout(timer);
      resolve(peer);
    });
    peer.on('error', (e) => {
      clearTimeout(timer);
      peer.destroy();
      reject(new Error(e.type === 'browser-incompatible' ? tr('TRANSFER.THIS_BROWSER_IS_NOT_SUPPORTED') : unavailable()));
    });
  });
}

function shortId() {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  const r = crypto.getRandomValues(new Uint8Array(8));
  for (const b of r) s += abc[b % abc.length];
  return `tesela-${s}`;
}

/** Recibe archivos por una conexión abierta (mismo protocolo en los dos sentidos). Devuelve
 * la función que recibe lo que llega por las conexiones extra. */
function receiveOn(conn: DataConnection, ev: ReceiverEvents, carry: File[] = []) {
  const eta = new Eta();
  // Modo antiguo: un archivo detrás de otro, trozos sin cabecera.
  let current: { meta: Extract<Ctrl, { t: 'file' }>; parts: BlobPart[]; got: number } | null = null;
  // Modo en paralelo: trozos con cabecera, de varios archivos a la vez y por varias conexiones.
  type Slot = { meta?: Extract<Ctrl, { t: 'file' }>; parts: Map<number, ArrayBuffer>; got: number; done?: boolean };
  const slots = new Map<number, Slot>();
  const order = new WeakMap<File, number>();
  let base = -1;
  let received = 0;
  let finishing = false;
  let batch: File[] = [];
  let lastTick = 0;
  const hello = () => {
    try {
      conn.send(JSON.stringify({ t: 'hi', v: 2 } satisfies Ctrl));
    } catch {
      /* aún no */
    }
  };
  conn.on('open', () => {
    watchRoute(conn);
    hello();
    ev.onConnected();
  });
  const slot = (i: number) => {
    let x = slots.get(i);
    if (!x) slots.set(i, (x = { parts: new Map(), got: 0 }));
    return x;
  };
  const tick = (index: number, total: number, name: string, force = false) => {
    const now = performance.now();
    if (!force && now - lastTick < 100) return;
    lastTick = now;
    const tb = [...slots.values()].find((x) => x.meta)?.meta?.totalBytes ?? 0;
    const done = Math.max(0, base) + received;
    ev.onProgress(index, total, tb ? Math.min(100, Math.round((done / tb) * 100)) : 0, name, eta.update(done, tb));
  };
  const finish = () => {
    ev.onFiles([...carry.splice(0), ...batch]);
    batch = [];
    slots.clear();
    base = -1;
    received = 0;
    finishing = false;
  };
  const complete = (i: number) => {
    const x = slots.get(i);
    if (!x || x.done || !x.meta || x.got < x.meta.size) return;
    x.done = true;
    const offs = [...x.parts.keys()].sort((a, b) => a - b);
    const file = new File(offs.map((o) => x.parts.get(o)!), x.meta.name, { type: x.meta.mime });
    order.set(file, i);
    batch.push(file);
    // En el orden en que se mandaron (en paralelo, uno pequeño puede acabar antes).
    batch.sort((p, q) => (order.get(p) ?? 0) - (order.get(q) ?? 0));
    x.parts.clear();
    try {
      conn.send(JSON.stringify({ t: 'got', index: i } satisfies Ctrl));
    } catch {
      /* el emisor ya no está */
    }
    if (finishing && [...slots.values()].every((y) => y.done)) finish();
  };
  const chunk = (data: unknown) => {
    const buf = data instanceof ArrayBuffer ? data : ArrayBuffer.isView(data) ? (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer) : null;
    if (!buf || buf.byteLength < HEAD) return;
    const h = new DataView(buf, 0, HEAD);
    const i = h.getUint32(0);
    const off = h.getUint32(4) + h.getUint32(8) * 2 ** 32;
    const x = slot(i);
    if (x.done) return;
    const body = buf.slice(HEAD);
    x.parts.set(off, body);
    x.got += body.byteLength;
    received += body.byteLength;
    if (x.meta) tick(i, x.meta.total, x.meta.name, x.got >= x.meta.size);
    complete(i);
  };
  conn.on('data', (data) => {
    if (typeof data === 'string') {
      const msg = JSON.parse(data) as Ctrl;
      if (msg.t === 'file' && msg.v === 2) {
        if (base < 0) {
          base = msg.before;
          eta.reset();
        }
        const x = slot(msg.index);
        x.meta = msg;
        tick(msg.index, msg.total, msg.name, true);
        complete(msg.index);
      } else if (msg.t === 'file') {
        current = { meta: msg, parts: [], got: 0 };
        if (msg.index === 0) eta.reset();
        ev.onProgress(msg.index, msg.total, msg.totalBytes ? Math.round((msg.before / msg.totalBytes) * 100) : 0, msg.name, eta.update(msg.before, msg.totalBytes));
      } else if (msg.t === 'end' && current) {
        batch.push(new File(current.parts, current.meta.name, { type: current.meta.mime }));
        try {
          conn.send(JSON.stringify({ t: 'got', index: current.meta.index } satisfies Ctrl));
        } catch {
          /* el emisor ya no está */
        }
        current = null;
      } else if (msg.t === 'done') {
        finishing = true;
        if ([...slots.values()].every((y) => y.done)) finish();
      }
      return;
    }
    if (!current) return chunk(data);
    // Según el navegador llega como ArrayBuffer, vista tipada o Blob.
    const part = data instanceof ArrayBuffer || data instanceof Blob ? data : ArrayBuffer.isView(data) ? data : null;
    if (part) {
      current.parts.push(part as BlobPart);
      current.got += part instanceof Blob ? part.size : part.byteLength;
      // Progreso global (todos los archivos), así la barra nunca vuelve atrás. Unas 10 veces por segundo.
      const now = performance.now();
      if (now - lastTick < 100 && current.got < current.meta.size) return;
      lastTick = now;
      const m = current.meta;
      const pct = m.totalBytes ? Math.min(100, Math.round(((m.before + current.got) / m.totalBytes) * 100)) : 100;
      ev.onProgress(m.index, m.total, pct, m.name, eta.update(m.before + current.got, m.totalBytes));
    }
  });
  // Si se corta a medias, lo que ya llegó entero no se pierde (el emisor sigue desde ahí).
  const flush = () => {
    current = null;
    slots.clear();
    base = -1;
    received = 0;
    finishing = false;
    // Un proyecto llega entero o nada: sus archivos se guardan hasta que el emisor termine.
    if (batch.some((f) => f.name.includes('~~'))) carry.push(...batch);
    else if (batch.length) ev.onFiles(batch);
    batch = [];
  };
  conn.on('close', flush);
  conn.on('error', () => {
    flush();
    ev.onError(tr('TRANSFER.THE_CONNECTION_WITH_THE_OTHER_DEVICE'));
  });
  if (conn.open) hello();
  // Lo que llega por las conexiones extra (siempre trozos con cabecera).
  const feed = (d: unknown) => {
    if (typeof d !== 'string') chunk(d);
  };
  hubOf(conn.connectionId).feed = feed;
  return feed;
}

type SendProgress = (index: number, total: number, pct: number, name: string, eta: number | null) => void;

/** Envía archivos por una conexión abierta, a trozos y sin desbordar el canal. */
async function sendOver(conn: DataConnection, files: File[], onProgress: SendProgress, from = 0, lanes: DataConnection[] | null = null) {
  const CUT = tr('COMMON.THE_CONNECTION_WAS_LOST');
  const channel = () => {
    const ch = conn.dataChannel;
    if (!conn.open || !ch || ch.readyState !== 'open') throw new Error(CUT);
    return ch;
  };
  // Espera a que el canal se vacíe por debajo de LOW_WATER (aviso del navegador, sin sondear).
  const drain = async () => {
    const ch = channel();
    if (ch.bufferedAmount <= HIGH_WATER) return;
    ch.bufferedAmountLowThreshold = LOW_WATER;
    await new Promise<void>((resolve, reject) => {
      const done = () => {
        ch.removeEventListener('bufferedamountlow', done);
        clearInterval(guard);
        resolve();
      };
      // Por si el aviso no llega (o se corta la conexión).
      const guard = setInterval(() => {
        try {
          if (channel().bufferedAmount <= LOW_WATER) done();
        } catch (e) {
          clearInterval(guard);
          ch.removeEventListener('bufferedamountlow', done);
          reject(e);
        }
      }, 250);
      ch.addEventListener('bufferedamountlow', done);
    });
  };
  const sctpMax = conn.peerConnection?.sctp?.maxMessageSize;
  const CHUNK = Math.max(MIN_CHUNK, Math.min(MAX_CHUNK, sctpMax && isFinite(sctpMax) && sctpMax > 0 ? sctpMax : MAX_CHUNK));
  if (!link.route) watchRoute(conn);
  const eta = new Eta();
  let lastTick = 0;
  const totalBytes = files.reduce((a, f) => a + f.size, 0) || 1;
  let before = files.slice(0, from).reduce((a, f) => a + f.size, 0);
  if (lanes) return sendParallel(conn, [conn, ...lanes], files, onProgress, from, CHUNK, totalBytes, before, eta);
  for (let i = from; i < files.length; i++) {
    const f = files[i];
    channel();
    conn.send(JSON.stringify({ t: 'file', name: f.name, mime: f.type, size: f.size, index: i, total: files.length, before, totalBytes } satisfies Ctrl));
    // Se lee el trozo siguiente mientras se envía el actual.
    let next: Promise<ArrayBuffer> | null = f.size ? f.slice(0, CHUNK).arrayBuffer() : null;
    for (let off = 0; off < f.size; off += CHUNK) {
      const buf = await next!;
      next = off + CHUNK < f.size ? f.slice(off + CHUNK, off + 2 * CHUNK).arrayBuffer() : null;
      await drain();
      conn.send(buf);
      // Progreso global: la barra avanza de 0 a 100 una sola vez para todo el envío.
      const sent = before + Math.min(f.size, off + CHUNK);
      const now = performance.now();
      if (now - lastTick > 100 || off + CHUNK >= f.size) {
        lastTick = now;
        onProgress(i, files.length, Math.round((sent / totalBytes) * 100), f.name, eta.update(sent, totalBytes));
      }
    }
    before += f.size;
    conn.send(JSON.stringify({ t: 'end' } satisfies Ctrl));
  }
  await drain();
  conn.send(JSON.stringify({ t: 'done' } satisfies Ctrl));
}

/** Envío en paralelo: cada conexión va cogiendo el siguiente trozo (con cabecera) y lo manda. */
async function sendParallel(
  main: DataConnection,
  all: DataConnection[],
  files: File[],
  onProgress: SendProgress,
  from: number,
  chunk: number,
  totalBytes: number,
  before: number,
  eta: Eta,
) {
  const CUT = tr('COMMON.THE_CONNECTION_WAS_LOST');
  const chOf = (c: DataConnection) => {
    const ch = c.dataChannel;
    if (!c.open || !ch || ch.readyState !== 'open') throw new Error(CUT);
    return ch;
  };
  const body = Math.max(MIN_CHUNK, chunk - HEAD);
  // Trozos en orden: archivo a archivo; el aviso de cada archivo va antes de su primer trozo.
  let fi = from;
  let off = 0;
  let announced = from - 1;
  let sent = before;
  let lastTick = 0;
  const next = (): { i: number; off: number; f: File } | null => {
    while (fi < files.length) {
      const f = files[fi];
      if (announced < fi) {
        announced = fi;
        chOf(main);
        const b = files.slice(0, fi).reduce((a, x) => a + x.size, 0);
        main.send(JSON.stringify({ t: 'file', v: 2, name: f.name, mime: f.type, size: f.size, index: fi, total: files.length, before: b, totalBytes } satisfies Ctrl));
      }
      if (off < f.size) {
        const r = { i: fi, off, f };
        off += body;
        return r;
      }
      fi++;
      off = 0;
    }
    return null;
  };
  const lane = async (c: DataConnection) => {
    const ch = chOf(c);
    ch.bufferedAmountLowThreshold = LOW_WATER;
    for (let job = next(); job; job = next()) {
      const end = Math.min(job.f.size, job.off + body);
      const data = await job.f.slice(job.off, end).arrayBuffer();
      const out = new Uint8Array(HEAD + data.byteLength);
      const h = new DataView(out.buffer);
      h.setUint32(0, job.i);
      h.setUint32(4, job.off % 2 ** 32);
      h.setUint32(8, Math.floor(job.off / 2 ** 32));
      out.set(new Uint8Array(data), HEAD);
      if (chOf(c).bufferedAmount > HIGH_WATER) {
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            ch.removeEventListener('bufferedamountlow', done);
            clearInterval(guard);
            resolve();
          };
          const guard = setInterval(() => {
            try {
              if (chOf(c).bufferedAmount <= LOW_WATER) done();
            } catch (e) {
              clearInterval(guard);
              ch.removeEventListener('bufferedamountlow', done);
              reject(e);
            }
          }, 250);
          ch.addEventListener('bufferedamountlow', done);
        });
      }
      c.send(out.buffer);
      sent += data.byteLength;
      const now = performance.now();
      if (now - lastTick > 100) {
        lastTick = now;
        onProgress(job.i, files.length, Math.round((sent / totalBytes) * 100), job.f.name, eta.update(sent, totalBytes));
      }
    }
  };
  // Hace falta al menos la principal; si una extra se corta, las demás siguen (sus trozos se pierden y
  // el archivo queda incompleto: el reintento lo vuelve a mandar desde el último archivo confirmado).
  await Promise.all(all.map(lane));
  onProgress(files.length - 1, files.length, 100, files[files.length - 1]?.name ?? '', 0);
  // Que salga todo antes de decir «hecho».
  for (const c of all) {
    while (c.open && c.dataChannel && c.dataChannel.bufferedAmount > 0) await new Promise((r) => setTimeout(r, 50));
  }
  chOf(main);
  main.send(JSON.stringify({ t: 'done' } satisfies Ctrl));
}

// ---------------------------------------------------------------------------
// Receptor (el dispositivo donde se edita)
// ---------------------------------------------------------------------------

export interface ReceiverEvents {
  onConnected(): void;
  onProgress(fileIndex: number, total: number, pct: number, name: string, eta: number | null): void;
  onFiles(files: File[]): void;
  onError(msg: string): void;
}

export class Receiver {
  private peer: PeerT | null = null;
  readonly id = shortId();

  static async start(ev: ReceiverEvents): Promise<Receiver> {
    const r = new Receiver();
    r.peer = await createPeer(r.id);
    r.peer.on('connection', (conn) => {
      if (!takeLane(conn)) r.accept(conn, ev);
    });
    r.peer.on('error', (e) => {
      if (e.type !== 'peer-unavailable') ev.onError(unavailable());
    });
    return r;
  }

  link(): string {
    return `${homeUrl()}?${param('enviar', 'send')}=${this.id}`;
  }

  /** Archivos de un proyecto que llegaron antes de un corte (se juntan con el resto). */
  private carry: File[] = [];

  private accept(conn: DataConnection, ev: ReceiverEvents) {
    receiveOn(conn, ev, this.carry);
  }

  stop() {
    this.peer?.destroy();
    this.peer = null;
  }
}

// ---------------------------------------------------------------------------
// Emisor (el móvil que tiene las fotos)
// ---------------------------------------------------------------------------

export class Sender {
  private peer: PeerT | null = null;
  private conn: DataConnection | null = null;

  static async connect(targetId: string): Promise<Sender> {
    const s = new Sender();
    s.target = targetId;
    s.peer = await createPeer();
    s.conn = await new Promise<DataConnection>((resolve, reject) => {
      const conn = s.peer!.connect(targetId, { reliable: true, serialization: 'raw' });
      const timer = setTimeout(() => reject(new TrError('TRANSFER.THE_OTHER_DEVICE_CANNOT_BE_FOUND')), OPEN_TIMEOUT);
      conn.on('open', () => {
        clearTimeout(timer);
        resolve(conn);
      });
      conn.on('data', (d) => {
        if (typeof d !== 'string') return;
        try {
          const m = JSON.parse(d) as Ctrl;
          if (m.t === 'hi') s.v2 = m.v >= 2;
          if (m.t === 'got') {
            // En paralelo pueden llegar desordenados: cuenta solo los seguidos desde el principio.
            s.gotSet.add(m.index);
            while (s.gotSet.has(s.acked)) s.acked++;
          }
        } catch {
          /* nada */
        }
      });
      s.peer!.on('error', (e) => {
        clearTimeout(timer);
        reject(
          new Error(
            e.type === 'peer-unavailable'
              ? tr('TRANSFER.THE_OTHER_DEVICE_CANNOT_BE_FOUND_2')
              : unavailable(),
          ),
        );
      });
    });
    return s;
  }

  get connected() {
    return !!this.conn?.open;
  }

  onClose(cb: () => void) {
    this.conn?.on('close', cb);
  }

  /** Archivos que el otro dispositivo ya ha recibido enteros (seguidos desde el primero). */
  acked = 0;
  private gotSet = new Set<number>();
  /** El otro dispositivo sabe recibir en paralelo. */
  private v2 = false;
  private lanes: DataConnection[] | null = null;
  private target = '';

  /** Envía `files` empezando por el número `from` (para seguir tras un corte). */
  async send(files: File[], onProgress: SendProgress, from = 0) {
    this.acked = from;
    this.gotSet = new Set(Array.from({ length: from }, (_, i) => i));
    // Una versión antigua no saluda: entonces se manda por una sola conexión, como antes.
    const t0 = performance.now();
    while (!this.v2 && performance.now() - t0 < 1500) await new Promise((r) => setTimeout(r, 50));
    let lanes: DataConnection[] | null = null;
    if (this.v2 && this.peer && this.conn) {
      this.lanes = (this.lanes ?? []).filter((c) => c.open);
      if (!this.lanes.length) this.lanes = await openLanes(this.peer, this.target, this.conn).catch(() => []);
      lanes = this.lanes;
    }
    await sendOver(this.conn!, files, onProgress, from, lanes);
  }

  stop() {
    this.peer?.destroy();
    this.peer = null;
  }
}

// ---------------------------------------------------------------------------
// Al revés: el que exporta ofrece los archivos y otro dispositivo los recoge
// ---------------------------------------------------------------------------

export interface OfferEvents {
  onConnected(): void;
  onProgress(index: number, total: number, pct: number, name: string, eta: number | null): void;
  onSent(): void;
  onError(msg: string): void;
}

/** El dispositivo que ha exportado: espera a que otro escanee el QR y le manda los archivos. */
export class Offer {
  private peer: PeerT | null = null;
  readonly id = shortId();

  static async start(files: File[], ev: OfferEvents): Promise<Offer> {
    const o = new Offer();
    o.peer = await createPeer(o.id);
    o.peer.on('connection', (conn) => {
      if (takeLane(conn)) return;
      let v2 = false;
      conn.on('data', (d) => {
        if (typeof d !== 'string') return;
        try {
          const m = JSON.parse(d) as Ctrl;
          if (m.t === 'hi') v2 = m.v >= 2;
        } catch {
          /* nada */
        }
      });
      conn.on('open', async () => {
        ev.onConnected();
        try {
          const t0 = performance.now();
          while (!v2 && performance.now() - t0 < 1500) await new Promise((r) => setTimeout(r, 50));
          await sendOver(conn, files, ev.onProgress, 0, v2 ? await lanesOf(conn) : null);
          ev.onSent();
        } catch (e) {
          ev.onError((e as Error).message);
        }
      });
      conn.on('error', () => ev.onError(tr('TRANSFER.THE_CONNECTION_WITH_THE_OTHER_DEVICE')));
    });
    o.peer.on('error', (e) => {
      if (e.type !== 'peer-unavailable') ev.onError(unavailable());
    });
    return o;
  }

  link(): string {
    return `${homeUrl()}?${param('recibir', 'receive')}=${this.id}`;
  }

  stop() {
    this.peer?.destroy();
    this.peer = null;
  }
}

/** El móvil que ha escaneado el QR del que exporta: recibe los archivos. */
export class Fetcher {
  private peer: PeerT | null = null;

  static async connect(targetId: string, ev: ReceiverEvents): Promise<Fetcher> {
    const f = new Fetcher();
    f.peer = await createPeer();
    await new Promise<void>((resolve, reject) => {
      const conn = f.peer!.connect(targetId, { reliable: true, serialization: 'raw' });
      const timer = setTimeout(() => reject(new TrError('TRANSFER.THE_OTHER_DEVICE_CANNOT_BE_FOUND')), OPEN_TIMEOUT);
      const feed = receiveOn(conn, ev);
      conn.on('open', () => {
        clearTimeout(timer);
        resolve();
        // Conexiones extra para recibir más rápido (lo que llega por ellas va a la principal).
        openLanes(f.peer!, targetId, conn)
          .then((ls) => ls.forEach((l) => l.on('data', feed)))
          .catch(() => {});
      });
      f.peer!.on('error', (e) => {
        clearTimeout(timer);
        reject(
          new Error(
            e.type === 'peer-unavailable'
              ? tr('TRANSFER.THE_OTHER_DEVICE_CANNOT_BE_FOUND_2')
              : unavailable(),
          ),
        );
      });
    });
    return f;
  }

  stop() {
    this.peer?.destroy();
    this.peer = null;
  }
}
