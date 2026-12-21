// Genera el favicon y los iconos de la app (PWA) a partir del logo de tesela:
// cuatro baldosas redondeadas. Sin dependencias: dibuja en memoria y escribe PNG con zlib.
// Se ejecuta solo antes de compilar (prebuild/prestart), así el repositorio solo tiene texto.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [11, 11, 13];
const FG = [244, 244, 245];
const DIM = 0.45; // las dos baldosas secundarias

// Logo en una caja de 40×40: columnas 22 y 14, filas 14 y 22, separación 4.
const TILES = [
  { x: 0, y: 0, w: 22, h: 14, a: 1 },
  { x: 26, y: 0, w: 14, h: 14, a: DIM },
  { x: 0, y: 18, w: 22, h: 22, a: DIM },
  { x: 26, y: 18, w: 14, h: 22, a: 1 },
];

function inRoundRect(px, py, r, rad) {
  const cx = Math.min(Math.max(px, r.x + rad), r.x + r.w - rad);
  const cy = Math.min(Math.max(py, r.y + rad), r.y + r.h - rad);
  return (px - cx) ** 2 + (py - cy) ** 2 <= rad * rad;
}

/** Dibuja el icono de `size` px. `pad`: margen relativo (para iconos "maskable"). `round`: radio del fondo. */
function draw(size, { pad = 0.2, round = 0.22, transparent = false } = {}) {
  const px = new Uint8Array(size * size * 4);
  const SS = 4; // supermuestreo para bordes suaves
  const inner = size * (1 - 2 * pad);
  const k = inner / 40;
  const off = size * pad;
  const bgRad = size * round;
  const bgRect = { x: 0, y: 0, w: size, h: size };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgCov = 0;
      let fg = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x + (sx + 0.5) / SS;
          const fy = y + (sy + 0.5) / SS;
          const inBg = transparent || inRoundRect(fx, fy, bgRect, bgRad);
          if (!inBg) continue;
          bgCov++;
          const lx = (fx - off) / k;
          const ly = (fy - off) / k;
          for (const t of TILES) {
            if (inRoundRect(lx, ly, t, 4)) {
              fg += t.a;
              break;
            }
          }
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      if (transparent) {
        const a = fg / n;
        px.set([...FG, Math.round(a * 255)], i);
      } else {
        const cov = bgCov / n;
        const f = bgCov ? fg / bgCov : 0;
        for (let c = 0; c < 3; c++) px[i + c] = Math.round(BG[c] + (FG[c] - BG[c]) * f);
        px[i + 3] = Math.round(cov * 255);
      }
    }
  }
  return png(size, size, px);
}

// --- PNG mínimo (RGBA 8 bits) ---
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Imagen para redes (1200×630): el logo a la izquierda y tres collages de colores a la derecha. */
function og() {
  const W = 1200;
  const H = 630;
  const px = new Uint8Array(W * H * 4);
  const SS = 2;
  const logo = { off: 450, k: 300 / 40, y: 165 };
  const skies = [
    [[249, 166, 108], [122, 74, 107]],
    [[91, 164, 230], [47, 84, 64]],
    [[59, 42, 107], [138, 107, 184]],
    [[246, 196, 83], [138, 90, 52]],
    [[239, 123, 123], [82, 41, 58]],
  ];
  // Tres "historias" (9:16) con celdas de degradado.
  const phones = [
    { x: 70, y: 95, w: 248, h: 440, cells: [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
    { x: 916, y: 135, w: 214, h: 380, cells: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  ];
  const rects = [];
  let n = 0;
  for (const p of phones) {
    for (const c of p.cells) {
      const g = 6;
      rects.push({ x: p.x + c[0] * p.w + g, y: p.y + c[1] * p.h + g, w: c[2] * p.w - 2 * g, h: c[3] * p.h - 2 * g, sky: skies[n++ % skies.length] });
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x + (sx + 0.5) / SS;
          const fy = y + (sy + 0.5) / SS;
          let col = BG;
          for (const p of phones) if (inRoundRect(fx, fy, p, 22)) col = [244, 244, 245];
          for (const r of rects) {
            if (inRoundRect(fx, fy, r, 12)) {
              const t = (fy - r.y) / r.h;
              col = r.sky[0].map((a, i) => a + (r.sky[1][i] - a) * t);
            }
          }
          const lx = (fx - logo.off) / logo.k;
          const ly = (fy - logo.y) / logo.k;
          for (const t of TILES) {
            if (inRoundRect(lx, ly, t, 4)) {
              col = BG.map((b, i) => b + (FG[i] - b) * t.a);
              break;
            }
          }
          acc = acc.map((a, i) => a + col[i]);
        }
      }
      const i = (y * W + x) * 4;
      px.set([...acc.map((a) => Math.round(a / (SS * SS))), 255], i);
    }
  }
  return png(W, H, px);
}

/** Archivo .ico con imágenes PNG dentro (lo admiten todos los navegadores actuales). */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(([n, data], i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(n >= 256 ? 0 : n, e);
    head.writeUInt8(n >= 256 ? 0 : n, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map(([, d]) => d)]);
}

mkdirSync('public/icons', { recursive: true });
const out = {
  'public/icons/favicon-32.png': draw(32, { pad: 0.14, round: 0.24 }),
  'public/icons/favicon-64.png': draw(64, { pad: 0.14, round: 0.24 }),
  'public/icons/apple-touch-icon.png': draw(180, { pad: 0.24, round: 0 }),
  'public/icons/icon-192.png': draw(192, { pad: 0.22, round: 0.22 }),
  'public/icons/icon-512.png': draw(512, { pad: 0.22, round: 0.22 }),
  'public/icons/maskable-512.png': draw(512, { pad: 0.3, round: 0 }),
  'public/icons/og.png': og(),
  // /favicon.ico: lo piden algunos navegadores y lectores aunque haya SVG (16, 32 y 48 px, en PNG dentro del ICO).
  'public/favicon.ico': ico([16, 32, 48].map((n) => [n, draw(n, { pad: 0.14, round: 0.24 })])),
};
for (const [file, buf] of Object.entries(out)) writeFileSync(file, buf);
console.log(`✔ Iconos generados (${Object.keys(out).length})`);
