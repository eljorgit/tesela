import { pathToFileURL } from 'node:url';
// Ejemplos de la portada y del README hechos con fotos reales de stock libres (CC0, del
// directorio de fotos de WordPress: sin licencia ni atribución obligatoria). Se descargan al
// compilar (en GitHub Actions hay internet) y se montan como collages JPG con sharp.
// Si alguna no se puede descargar, se usa la ilustración vectorial de siempre, pasada a JPG.
import { readdirSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import ts from 'typescript';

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


/** Pegatinas de la app (core/stickers.ts) para los ejemplos, con su borde blanco troquelado. */
let stickerList = null;
async function stickers() {
  if (stickerList) return stickerList;
  const src = readFileSync('src/app/core/stickers.ts', 'utf8');
  // Aquí solo hacen falta los dibujos: los nombres (traducidos con tr) no se usan.
  const js = ts
    .transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } })
    .outputText.replace(/import \{ tr \} from '\.\/i18n';/, 'const tr = (k) => k;');
  mkdirSync('.cache', { recursive: true });
  writeFileSync('.cache/stickers.mjs', js);
  stickerList = (await import(`${pathToFileURL('.cache/stickers.mjs').href}?${Date.now()}`)).STICKERS;
  return stickerList;
}
async function sticker(id, size, rotate = 0) {
  const def = (await stickers()).find((s) => s.id === id);
  const inner = def.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -14 228 228" width="${size}" height="${size}"><defs><filter id="o" x="-10%" y="-10%" width="120%" height="120%"><feMorphology in="SourceAlpha" operator="dilate" radius="9" result="d"/><feFlood flood-color="#fff"/><feComposite in2="d" operator="in" result="w"/><feGaussianBlur in="d" stdDeviation="5" result="b"/><feFlood flood-color="#000" flood-opacity=".25"/><feComposite in2="b" operator="in" result="s"/><feOffset in="s" dy="4" result="so"/><feMerge><feMergeNode in="so"/><feMergeNode in="w"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g filter="url(#o)">${inner}</g></svg>`;
  let img = sharp(Buffer.from(svg)).png();
  if (rotate) img = sharp(await img.toBuffer()).rotate(rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  return img.toBuffer();
}

/** Marco con hueco (public/frames) con una o varias fotos dentro, a `width` px y girado. */
async function framed(file, holes, names, photos, width, rotate = 0) {
  const frame = sharp(`public/frames/${file}`);
  const meta = await frame.metadata();
  const layers = [];
  for (let i = 0; i < holes.length; i++) {
    const [x, y, w, h] = holes[i].map(Math.round);
    layers.push({ input: await sharp(photos[names[i % names.length]]).rotate().resize(w, h, { fit: 'cover', position: 'attention' }).toBuffer(), left: x, top: y });
  }
  layers.push({ input: await frame.png().toBuffer(), left: 0, top: 0 });
  const full = await sharp({ create: { width: meta.width, height: meta.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
  // Las fotos solo ocupan los huecos y el marco va encima: lo de fuera ya es transparente.
  // (Antes se rehacía la transparencia y los bordes semitransparentes quedaban negros.)
  let out = sharp(full).resize(Math.round(width));
  out = sharp(await out.png().toBuffer());
  if (rotate) out = out.rotate(rotate, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  return out.png().toBuffer();
}

/** Coloca capas (buffer PNG) centradas en (cx, cy) sobre un fondo. */
async function scene(W, H, bg, items, overlaySvg = '') {
  const layers = [];
  for (const [buf, cx, cy] of items) {
    const m = await sharp(buf).metadata();
    layers.push({ input: buf, left: Math.round(cx * W - m.width / 2), top: Math.round(cy * H - m.height / 2) });
  }
  if (overlaySvg) layers.push({ input: Buffer.from(`<svg width="${W}" height="${H}">${overlaySvg}</svg>`), left: 0, top: 0 });
  const base = typeof bg === 'string' ? sharp({ create: { width: W, height: H, channels: 3, background: bg } }) : sharp(bg);
  return base.composite(layers).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}

/** Escribe docs/ejemplo-*.jpg. Devuelve true si se hicieron con fotos reales. */
/** Ejemplos en JPG (README, redes) y, para la web, en WebP: a su tamaño y en pequeño (portada). */
export async function buildExamples(outDir, fallbackSvgs) {
  const real = await buildJpgs(outDir, fallbackSvgs);
  for (const f of readdirSync(outDir).filter((x) => /^ejemplo-.*\.jpg$/.test(x))) {
    const src = `${outDir}/${f}`;
    const base = src.replace(/\.jpg$/, '');
    await sharp(src).webp({ quality: 78 }).toFile(`${base}.webp`);
    await sharp(src).resize({ width: 300 }).webp({ quality: 76 }).toFile(`${base}-sm.webp`);
  }
  return real;
}

async function buildJpgs(outDir, fallbackSvgs) {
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
  // Con marcos y pegatinas (los marcos con hueco de la app, con fotos dentro).
  const blur = (name, b = 0.75) => sharp(photos[name]).rotate().resize(W, H, { fit: 'cover' }).blur(30).modulate({ brightness: b }).toBuffer();
  const title = (txt, y, size = 64, color = '#fff') =>
    `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="${size}" fill="${color}" style="paint-order:stroke" stroke="rgba(0,0,0,.25)" stroke-width="2">${txt}</text>`;
  writeFileSync(
    `${outDir}/ejemplo-camara.jpg`,
    await scene(W, H, await blur('lake'), [
      [await framed('camara-retro.webp', [[164.2, 300.3, 732, 496.6]], ['lake'], photos, 500, -4), 0.5, 0.44],
      [await sticker('plane', 130, 12), 0.8, 0.16],
      [await sticker('sparkle', 100), 0.17, 0.66],
      [await sticker('heart', 110, -12), 0.82, 0.68],
      // Sin texto: la misma imagen sirve para la página en español y en inglés.
    ]),
  );
  writeFileSync(
    `${outDir}/ejemplo-fotomaton.jpg`,
    await scene(W, H, '#f6d6dc', [
      [await framed('fotomaton-3.webp', [[38.9, 51.9, 561.8, 424.6], [42.6, 517.3, 559.9, 422.7], [42.6, 982.6, 559.9, 420.9]], ['dog', 'cat', 'beach'], photos, 300, 5), 0.52, 0.5],
      [await sticker('love', 150, -14), 0.2, 0.14],
      [await sticker('star', 110, 10), 0.84, 0.86],
      [await sticker('paw', 96, -8), 0.14, 0.82],
    ]),
  );
  writeFileSync(
    `${outDir}/ejemplo-avion.jpg`,
    await scene(W, H, '#e9e5dd', [
      [await framed('ventanilla.webp', [[348.6, 456.2, 508.2, 700.7]], ['dawn'], photos, 540), 0.5, 0.5],
      [await sticker('plane', 140, -10), 0.24, 0.12],
      [await sticker('sun', 110), 0.82, 0.88],
    ]),
  );
  writeFileSync(
    `${outDir}/ejemplo-tele.jpg`,
    await scene(W, H, await blur('flowers', 0.55), [
      [await framed('tele-tubo.webp', [[137.7, 130.2, 906.5, 702.5]], ['palace'], photos, 500, 3), 0.5, 0.42],
      [await framed('album.webp', [[343.4, 285.3, 721, 492]], ['coffee'], photos, 330, -6), 0.34, 0.78],
      [await sticker('wow', 130, 12), 0.78, 0.74],
    ]),
  );
  return true;
}
