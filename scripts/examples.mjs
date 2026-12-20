// Ejemplos de la portada y del README hechos con fotos reales de stock libres (CC0, del
// directorio de fotos de WordPress: sin licencia ni atribución obligatoria). Se descargan al
// compilar (en GitHub Actions hay internet) y se montan como collages JPG con sharp.
// Si alguna no se puede descargar, se usa la ilustración vectorial de siempre, pasada a JPG.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** Fotos CC0 de https://wordpress.org/photos/ (página de cada una en `page`). */
export const PHOTOS = {
  lake: { url: 'https://pd.w.org/2026/04/91369e4bad0b883f5.07537845-1536x1024.jpeg', page: 'https://wordpress.org/photos/photo/91369e4bad/' },
  beach: { url: 'https://pd.w.org/2026/12/3296b22aad935d226.17295183-768x576.jpeg', page: 'https://wordpress.org/photos/photo/3296b22aad/' },
  dog: { url: 'https://pd.w.org/2026/12/776b189f4c4a0893.40356357-768x988.jpeg', page: 'https://wordpress.org/photos/photo/776b189f4c/' },
  cat: { url: 'https://pd.w.org/2026/11/6396aea7c13dafed3.23615139-768x1152.jpg', page: 'https://wordpress.org/photos/photo/6396aea7c1/' },
  flowers: { url: 'https://pd.w.org/2026/11/9176aea97ae4939c4.04967401-768x1365.jpeg', page: 'https://wordpress.org/photos/photo/9176aea97a/' },
  coffee: { url: 'https://pd.w.org/2026/12/2166b0e9588a4a220.00250250-768x432.jpg', page: 'https://wordpress.org/photos/photo/2166b0e958/' },
  palace: { url: 'https://pd.w.org/2026/12/806b0f0285546524.03542319-768x1024.jpeg', page: 'https://wordpress.org/photos/photo/806b0f0285/' },
  dawn: { url: 'https://pd.w.org/2025/04/23367ef6cadecfbf0.65309783-1536x1152.jpg', page: 'https://wordpress.org/photos/photo/23367ef6ca/' },
};

const CACHE = '.cache/photos';

async function download(name, url) {
  const file = `${CACHE}/${name}.jpg`;
  if (existsSync(file)) return readFileSync(file);
  // Para probar sin internet: EXAMPLE_PHOTOS=carpeta con <nombre>.jpg
  const local = process.env.EXAMPLE_PHOTOS && `${process.env.EXAMPLE_PHOTOS}/${name}.jpg`;
  if (local && existsSync(local)) return readFileSync(local);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'tesela-build (+https://tesela.malvioapps.com)' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const buf = Buffer.from(await r.arrayBuffer());
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(file, buf);
      return buf;
    } catch (e) {
      if (attempt === 2) throw e;
    }
  }
}

/** Foto recortada para llenar w×h (como «cover»), con esquinas redondeadas opcionales. */
async function cell(buf, w, h, { radius = 0, circle = false } = {}) {
  let img = sharp(buf).rotate().resize(Math.round(w), Math.round(h), { fit: 'cover', position: 'attention' });
  if (radius || circle) {
    const mask = circle
      ? `<svg width="${w}" height="${h}"><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2}"/></svg>`
      : `<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${radius}"/></svg>`;
    img = img.composite([{ input: Buffer.from(mask), blend: 'dest-in' }]).png();
  }
  return img.toBuffer();
}

/** Monta un collage: `cells` en fracciones del lienzo (x, y, w, h, opciones). */
async function collage(W, H, bg, cells, photos, overlaySvg = '') {
  const layers = [];
  for (const c of cells) {
    const [fx, fy, fw, fh, name, opts = {}] = c;
    const gap = opts.gap ?? 0;
    const x = Math.round(fx * W + gap / 2);
    const y = Math.round(fy * H + gap / 2);
    const w = Math.round(fw * W - gap);
    const h = Math.round(fh * H - gap);
    layers.push({ input: await cell(photos[name], w, h, opts), left: x, top: y });
  }
  if (overlaySvg) layers.push({ input: Buffer.from(`<svg width="${W}" height="${H}">${overlaySvg}</svg>`), left: 0, top: 0 });
  const base = typeof bg === 'string' ? sharp({ create: { width: W, height: H, channels: 3, background: bg } }) : sharp(bg);
  return base.composite(layers).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}

/** Escribe docs/ejemplo-*.jpg. Devuelve true si se hicieron con fotos reales. */
export async function buildExamples(outDir, fallbackSvgs) {
  mkdirSync(outDir, { recursive: true });
  let photos = null;
  try {
    photos = {};
    for (const [name, p] of Object.entries(PHOTOS)) photos[name] = await download(name, p.url);
  } catch (e) {
    console.warn(`⚠ No se pudieron descargar las fotos de ejemplo (${e.message}); se usan ilustraciones.`);
    photos = null;
  }

  if (!photos) {
    for (const [name, svg] of Object.entries(fallbackSvgs)) {
      const jpg = await sharp(Buffer.from(svg)).flatten({ background: '#0b0b0d' }).jpeg({ quality: 86 }).toBuffer();
      writeFileSync(`${outDir}/${name.replace('.svg', '.jpg')}`, jpg);
    }
    return false;
  }

  const g = { gap: 14 };
  const W = 540;
  const H = 960;
  // Historia clásica: una grande arriba y dos abajo.
  writeFileSync(
    `${outDir}/ejemplo-historia.jpg`,
    await collage(W, H, '#ffffff', [
      [0, 0, 1, 0.5, 'lake', g],
      [0, 0.5, 0.5, 0.5, 'dog', g],
      [0.5, 0.5, 0.5, 0.5, 'beach', g],
    ], photos),
  );

  // Formas: fondo desenfocado, una foto redonda y dos con esquinas.
  const blurBg = await sharp(photos.flowers).rotate().resize(W, H, { fit: 'cover' }).blur(28).modulate({ brightness: 0.8 }).toBuffer();
  writeFileSync(
    `${outDir}/ejemplo-formas.jpg`,
    await collage(W, H, blurBg, [
      [0.08, 0.05, 0.84, 0.48, 'cat', { circle: true }],
      [0.06, 0.56, 0.42, 0.4, 'coffee', { radius: 26 }],
      [0.52, 0.56, 0.42, 0.4, 'flowers', { radius: 26 }],
    ], photos),
  );

  // Cuadrícula de cinco, con fondo crema y separación.
  writeFileSync(
    `${outDir}/ejemplo-cuadricula.jpg`,
    await collage(W, H, '#f4efe6', [
      [0, 0, 0.5, 1 / 3, 'palace', { gap: 12 }],
      [0.5, 0, 0.5, 1 / 3, 'coffee', { gap: 12 }],
      [0, 1 / 3, 1, 1 / 3, 'dawn', { gap: 12 }],
      [0, 2 / 3, 0.5, 1 / 3, 'cat', { gap: 12 }],
      [0.5, 2 / 3, 0.5, 1 / 3, 'beach', { gap: 12 }],
    ], photos),
  );

  // Carrusel panorámico de tres diapositivas 4:5: la foto de arriba cruza las tres.
  const CW = 1296;
  const CH = 540;
  const cuts = [1, 2]
    .map((i) => `<line x1="${(CW * i) / 3}" y1="0" x2="${(CW * i) / 3}" y2="${CH}" stroke="#fff" stroke-width="3" stroke-dasharray="12 9" opacity=".9"/>`)
    .join('');
  writeFileSync(
    `${outDir}/ejemplo-carrusel.jpg`,
    await collage(CW, CH, '#ffffff', [
      [0, 0, 1, 0.62, 'dawn'],
      [0, 0.62, 1 / 3, 0.38, 'lake'],
      [1 / 3, 0.62, 1 / 3, 0.38, 'dog'],
      [2 / 3, 0.62, 1 / 3, 0.38, 'flowers'],
    ], photos, cuts),
  );
  return true;
}
