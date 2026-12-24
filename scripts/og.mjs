// Imagen para compartir el enlace (WhatsApp, X, Facebook…): solo el logo y el nombre, centrados
// (WhatsApp recorta en cuadrado por el centro). El texto se convierte en trazos con la fuente
// Inter, así no depende de las fuentes instaladas donde se compila.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import opentype from 'opentype.js';
import sharp from 'sharp';

const font = (w) => opentype.parse(Uint8Array.from(readFileSync(`node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff`)).buffer);
const bold = font(700);

/** Texto como trazo SVG, centrado en x. */
function text(f, str, size, cx, y, fill, letter = 0) {
  const path = f.getPath(str, 0, 0, size, { letterSpacing: letter });
  const bb = path.getBoundingBox();
  const w = bb.x2 - bb.x1;
  const d = f.getPath(str, cx - w / 2 - bb.x1, y, size, { letterSpacing: letter }).toPathData(2);
  return `<path d="${d}" fill="${fill}"/>`;
}

export async function buildOg(outDir, file) {
  const W = 1200;
  const H = 630;
  const cx = W / 2;
  // Logo: cuatro baldosas (las del icono), centradas arriba.
  const s = 26; // unidad
  const lx = cx - (s * 5.5 + 10) / 2;
  const ly = 168;
  const tile = (x, y, w, h, o) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${s * 0.55}" fill="#fafafa" opacity="${o}"/>`;
  const logo =
    tile(lx, ly, s * 3.2, s * 2, 1) +
    tile(lx + s * 3.2 + 10, ly, s * 2.3, s * 2, 0.45) +
    tile(lx, ly + s * 2 + 10, s * 3.2, s * 3.2, 0.45) +
    tile(lx + s * 3.2 + 10, ly + s * 2 + 10, s * 2.3, s * 3.2, 1);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><radialGradient id="g" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="#1b1b22"/><stop offset="1" stop-color="#09090b"/></radialGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/>
    ${logo}
    ${text(bold, 'tesela', 120, cx, 470, '#fafafa', -0.035)}
  </svg>`;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(`${outDir}/${file}`, await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer());
}
