// Capturas de la app para las guías, con flechas, círculos y recuadros sobre los controles de cada paso.
//
//   npm run guide-shots                                      la última compilación (dist/); necesita PRIMEUI_LICENSE
//   npm run guide-shots -- --url=https://tesela.malvioapps.com   la web publicada
//   npm run guide-shots -- --only=carrusel                   una sola guía
//
// Al publicar, GitHub Actions las rehace con la compilación nueva (.github/workflows/deploy.yml). Las de public/guides/
// del repositorio son las de reserva: se publican si allí falla algún paso. Solo se guardan si han salido todas.
// Cada marca busca su control en la app. Si ya no está, el script falla y dice qué guía hay que revisar.
// Usa el Chrome instalado y las fotos de ejemplo de .cache/photos (las descarga `npm run build`).
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DIST = 'dist/tesela/browser';
const OUT = 'public/guides';
/** Cada paso se captura dos veces. `clip`: tamaño del recorte, en píxeles de la app (se guarda al doble). */
const DEVICES = {
  mobile: { viewport: { width: 390, height: 844 }, clip: { width: 390, height: 360 }, touch: true },
  desktop: { viewport: { width: 1024, height: 640 }, clip: { width: 800, height: 500 }, touch: false },
};

const photo = (name) => {
  const file = `.cache/photos/${name}.jpg`;
  if (!existsSync(file)) throw new Error(`Falta ${file}: ejecuta antes «npm run build».`);
  return file;
};

/* ---------- Pasos comunes ---------- */

const tab = (p, icon) => p.locator(`nav.tabs .tab:has(.${icon})`).click();
const selectCell = async (p, n) => {
  await p.locator('.overlay .cell').nth(n).click();
  await p.locator('app-cell-panel .slider-row').first().waitFor();
};
/** Marca (y elige) el diseño cuyos huecos cumplen `test`; las medidas van de 0 a 1. */
const pickPreset = async (p, test) => {
  const index = await p.locator('.preset:not(.creative)').evaluateAll(
    (els, src) =>
      els.findIndex((el) => {
        const box = el.querySelector('svg').viewBox.baseVal;
        const n = (r, a) => Number(r.getAttribute(a)) / (a === 'x' || a === 'width' ? box.width : box.height);
        const rects = [...el.querySelectorAll('rect')].map((r) => ({ x: n(r, 'x'), y: n(r, 'y'), w: n(r, 'width'), h: n(r, 'height') }));
        return new Function('r', `return (${src})(r)`)(rects);
      }),
    String(test),
  );
  if (index < 0) throw new Error('No hay ningún diseño con esos huecos');
  const preset = p.locator('.preset:not(.creative)').nth(index);
  await preset.click();
  return preset;
};
const openExport = async (p) => {
  await p.locator('.export-btn').click();
  await p.locator('.p-dialog').waitFor();
};

/* ---------- Qué se ve en cada paso ----------
 * Cada paso prepara la app y devuelve las marcas: { at: control, as: 'box' | 'circle' | 'line' (solo la flecha),
 * arrow: de dónde viene la flecha, fit: ceñir la marca a su contenido }. */
const GUIDES = {
  cuadricula: {
    format: 'post',
    files: ['dog', 'cat', 'lake', 'coffee', 'palace'],
    home: (p) => [{ at: p.locator('.kind button').nth(1) }, { at: p.locator('.cta p-button').first(), arrow: 'top-right' }],
    steps: [
      async (p) => {
        const at = await pickPreset(p, (r) => r.length === 5 && r.filter((c) => c.w > 0.9).length === 1 && r.some((c) => c.w > 0.9 && c.y > 0.15 && c.y + c.h < 0.85));
        return [{ at, arrow: 'top-right' }];
      },
      async (p) => {
        await selectCell(p, 2);
        return [{ at: p.locator('app-cell-panel .slider-row').first(), arrow: 'top-right' }];
      },
    ],
  },
  tele: {
    format: 'story',
    files: ['beach', 'clip'],
    steps: [
      async (p) => {
        await pickPreset(p, (r) => r.length === 2 && r.every((c) => c.w > 0.9));
        const at = p.locator('app-layout-panel .chip', { hasText: '40 / 60' });
        await at.click();
        return [{ at, arrow: 'top-right' }];
      },
      async (p) => {
        await selectCell(p, 1);
        return [{ at: p.locator('app-cell-panel .trim'), arrow: 'top-right' }];
      },
      async (p) => [{ at: p.locator('.badge.snd').first(), as: 'circle', arrow: 'left' }],
    ],
  },
  fotomaton: {
    format: 'post',
    files: ['lake', 'dawn'],
    home: (p) => [{ at: p.locator('.post-opts .chips'), fit: true, arrow: 'right' }],
    steps: [
      async (p) => {
        const at = await pickPreset(p, (r) => r.length === 2 && Math.abs(r[0].h - r[1].h) < 0.02 && r[0].w > 0.9);
        return [{ at, arrow: 'top-right' }];
      },
      async (p) => {
        const at = p.locator('app-layout-panel .chips').first().locator('.chip').nth(1);
        await at.click();
        return [{ at, arrow: 'top-right' }];
      },
    ],
  },
  carrusel: {
    format: 'carousel',
    files: ['lake'],
    home: (p) => [{ at: p.locator('.post-opts .chips button').first() }, { at: p.locator('.post-opts .slides'), fit: true, arrow: 'right' }],
    steps: [
      async (p) => [
        { at: p.locator('.cut').nth(0), as: 'line', arrow: 'bottom-left' },
        { at: p.locator('.cut').nth(1), as: 'line', arrow: 'bottom-right' },
      ],
      async (p) => {
        await openExport(p);
        return [{ at: p.locator('.p-dialog p-button').last(), arrow: 'bottom-left' }];
      },
    ],
  },
  historia: {
    format: 'story',
    files: ['dawn', 'coffee', 'beach'],
    home: (p) => [{ at: p.locator('.kind button').nth(0) }, { at: p.locator('.cta p-button').first() }],
    steps: [
      async (p) => {
        await pickPreset(p, (r) => r.length === 3 && r.every((c) => c.w > 0.9));
        return [{ at: p.locator('.ig-top'), arrow: 'left' }, { at: p.locator('.ig-bottom'), arrow: 'right' }];
      },
      async (p) => [{ at: p.locator('[data-track="preview"]'), as: 'circle', arrow: 'bottom-left' }],
    ],
  },
  camara: {
    format: 'post',
    files: ['lake', 'dawn'],
    steps: [
      async (p) => {
        await selectCell(p, 0);
        return [{ at: p.locator('.cell-head .meta'), fit: true, arrow: 'right' }];
      },
      async (p) => {
        await tab(p, 'bi-layers');
        return [{ at: p.locator('nav.tabs .tab:has(.bi-layers)'), as: 'circle' }];
      },
      async (p) => {
        await openExport(p);
        return [{ at: p.locator('.p-dialog p-select, .p-dialog .p-select').first() }, { at: p.locator('.p-dialog p-button').last(), arrow: 'bottom-left' }];
      },
    ],
  },
};

/* ---------- Marcas ---------- */

/** Dibuja las marcas encima de la app. Con más de una, llevan número. */
function draw({ marks, clip }) {
  const COLOR = '#ffd23f';
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.id = 'guide-marks';
  svg.setAttribute('style', `position:fixed;inset:0;width:${innerWidth}px;height:${innerHeight}px;z-index:2147483647;pointer-events:none`);
  const add = (name, attrs, text) => {
    const el = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (text) el.textContent = text;
    svg.append(el);
  };
  // Cada trazo lleva debajo otro oscuro, para que se vea también sobre una foto clara.
  const stroke = (name, attrs) => {
    for (const [color, width] of [['rgba(0,0,0,.6)', 7], [COLOR, 3.5]])
      add(name, { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...attrs });
  };
  const inside = (v, min, max) => Math.min(max, Math.max(min, v));
  const DIR = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
  marks.forEach(({ box, as, arrow, pad }, i) => {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    let rx = box.width / 2 + pad + (pad < 6 ? 3 : 0);
    let ry = box.height / 2 + pad;
    if (as === 'circle') {
      rx = Math.max(rx, 20);
      ry = Math.max(ry, 20);
      stroke('ellipse', { cx, cy, rx, ry });
    } else if (as === 'box') {
      // Un control que ocupa todo el ancho no puede dejar su recuadro fuera de la imagen.
      const x0 = Math.max(clip.x + 4, cx - rx);
      const x1 = Math.min(clip.x + clip.width - 4, cx + rx);
      stroke('rect', { x: x0, y: cy - ry, width: x1 - x0, height: ry * 2, rx: 12 });
      rx = (x1 - x0) / 2;
    }
    if (arrow) {
      const [dx, dy] = arrow.split('-').reduce((s, k) => [s[0] + DIR[k][0], s[1] + DIR[k][1]], [0, 0]);
      const diagonal = dx && dy;
      // En diagonal, la punta entra por arriba o por abajo, algo hacia ese lado.
      const tipX = diagonal ? cx + dx * rx * (as === 'circle' ? 0.6 : as === 'line' ? 0 : 0.45) : cx + dx * (rx + 5);
      const tipY = as === 'line' ? cy + dy * (box.height / 2 + 5) : diagonal ? cy + dy * (ry * (as === 'circle' ? 0.8 : 1) + 5) : cy + dy * (ry + 5);
      const len = 58;
      const fromX = inside(tipX + dx * len, clip.x + 14, clip.x + clip.width - 14);
      const fromY = inside(tipY + dy * len, clip.y + 14, clip.y + clip.height - 14);
      const midX = (tipX + fromX) / 2 + (diagonal ? dx * 14 : -dy * 14);
      const midY = (tipY + fromY) / 2 + (diagonal ? -dy * 14 : -Math.abs(dx) * 14);
      const a = Math.atan2(tipY - midY, tipX - midX);
      const wing = (s) => `${tipX - 14 * Math.cos(a + s)} ${tipY - 14 * Math.sin(a + s)}`;
      stroke('path', { d: `M${fromX} ${fromY}Q${midX} ${midY} ${tipX} ${tipY}M${wing(0.5)}L${tipX} ${tipY}L${wing(-0.5)}` });
    }
    if (marks.length > 1 && as !== 'line') {
      const bx = inside(cx - rx * (as === 'circle' ? 0.75 : 1), clip.x + 13, clip.x + clip.width - 13);
      const by = inside(cy - ry * (as === 'circle' ? 0.75 : 1), clip.y + 13, clip.y + clip.height - 13);
      add('circle', { cx: bx, cy: by, r: 11, fill: COLOR, stroke: 'rgba(0,0,0,.6)', 'stroke-width': 2 });
      add('text', { x: bx, y: by + 4.5, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, 'font-family': 'Inter, system-ui, sans-serif', fill: '#111' }, String(i + 1));
    }
  });
  document.body.append(svg);
}

/** Imágenes hechas, por nombre: se escriben al final. */
const done = new Map();

async function shoot(page, marks, file, size) {
  const first = marks[0].at;
  await first.scrollIntoViewIfNeeded({ timeout: 4000 });
  // En un panel con desplazamiento, deja el control hacia el centro.
  await first.evaluate((el) => el.closest('.panel')?.contains(el) && el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(700);
  // El aviso de PrimeNG sale un poco después de abrir, en un shadow DOM cerrado: solo se ve su contenedor.
  if (await page.locator('#p-license-host').count())
    throw new Error('esta compilación lleva el aviso de licencia de PrimeUI: pon PRIMEUI_LICENSE en .env o usa --url con la web publicada');
  const boxes = [];
  for (const { at, as = 'box', arrow, fit } of marks) {
    const box =
      (await at.count()) === 1 &&
      (fit
        ? await at.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const { x, y, width, height } = range.getBoundingClientRect();
            return { x, y, width, height };
          })
        : await at.boundingBox());
    if (!box) throw new Error(`No se encuentra el control: ${at}`);
    boxes.push({ box, as, arrow, pad: fit ? 3 : 6 });
  }
  const { width, height } = page.viewportSize();
  // El recorte se centra en las marcas; si no caben enteras, el paso hay que replantearlo.
  const center = (start, length, room, total, name) => {
    const from = Math.min(...boxes.map((m) => m.box[start]));
    const to = Math.max(...boxes.map((m) => m.box[start] + m.box[length]));
    if (from < 0 || to > total || to - from > room) throw new Error(`Las marcas no caben ${name} (${Math.round(from)}–${Math.round(to)})`);
    return Math.round(Math.min(total - room, Math.max(0, (from + to - room) / 2)));
  };
  const clip = { x: center('x', 'width', size.width, width, 'a lo ancho'), y: center('y', 'height', size.height, height, 'a lo alto'), ...size };
  await page.evaluate(draw, { marks: boxes, clip });
  const png = await page.screenshot({ clip, animations: 'disabled' });
  await page.evaluate(() => document.getElementById('guide-marks').remove());
  done.set(file, await sharp(png).webp({ quality: 82 }).toBuffer());
}

/** Un clip corto con sonido, hecho en el navegador a partir de una foto. */
async function makeClip(browser) {
  const page = await browser.newPage();
  const src = `data:image/jpeg;base64,${readFileSync(photo('dog')).toString('base64')}`;
  const base64 = await page.evaluate(async (url) => {
    const img = await createImageBitmap(await (await fetch(url)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: 720, height: 920 });
    const g = canvas.getContext('2d');
    const audio = new AudioContext();
    const out = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.connect(out);
    tone.start();
    const stream = new MediaStream([...canvas.captureStream(30).getTracks(), ...out.stream.getTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: 'video/mp4' });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const t0 = performance.now();
    const timer = setInterval(() => {
      const z = 1 + (performance.now() - t0) / 40000;
      g.drawImage(img, (720 - 720 * z) / 2, (920 - 920 * z) / 2, 720 * z, 920 * z);
    }, 33);
    rec.start();
    await new Promise((ok) => setTimeout(ok, 6000));
    const stopped = new Promise((ok) => (rec.onstop = ok));
    rec.stop();
    await stopped;
    clearInterval(timer);
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }, src);
  await page.close();
  return { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from(base64, 'base64') };
}

/* ---------- Ejecución ---------- */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  let file = DIST + decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (file.endsWith('/')) file += 'index.html';
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});

let base = arg('url')?.replace(/\/$/, '');
if (!base) {
  if (!existsSync(`${DIST}/index.html`)) throw new Error('Falta la compilación: ejecuta antes «npm run build».');
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
}
const only = arg('only');
if (only && !GUIDES[only]) throw new Error(`No hay guía «${only}». Hay: ${Object.keys(GUIDES).join(', ')}`);

const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const failed = [];
try {
  const list = Object.entries(GUIDES).filter(([name]) => !only || name === only);
  const clip = list.some(([, g]) => g.files.includes('clip')) ? await makeClip(browser) : null;

  async function run([name, g], lang, device) {
    const { viewport, clip: size, touch } = DEVICES[device];
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 2,
      isMobile: touch,
      hasTouch: touch,
      locale: lang === 'es' ? 'es-ES' : 'en-GB',
      serviceWorkers: 'block',
    });
    let step = 0;
    try {
      // Estas visitas no son de nadie: no cuentan en las estadísticas.
      await context.route(/goatcounter|gc\.zgo\.at/, (r) => r.abort());
      const page = await context.newPage();
      const save = (marks) => shoot(page, marks, `${OUT}/${name}-${step}-${lang}-${device}.webp`, size);
      await page.goto(`${base}/${lang === 'es' ? '' : 'en/'}#crear-${g.format}`);
      await page.locator('.kind button').first().waitFor();
      await page.waitForTimeout(800);
      if (g.home) {
        step++;
        await save(g.home(page));
      }
      const input = page.locator('app-home input[type=file]').first();
      const files = await Promise.all(
        g.files.map((f) => (f === 'clip' ? clip : { name: `${f}.jpg`, mimeType: 'image/jpeg', buffer: readFileSync(photo(f)) })),
      );
      await input.setInputFiles(files);
      await page.locator('.overlay .cell').nth(g.files.length - 1).waitFor();
      await page.waitForTimeout(1500);
      // En un post, la vista del perfil añade otras líneas discontinuas: fuera.
      const profile = page.locator('.ig-toggle.on');
      if (g.format !== 'story' && (await profile.count())) await profile.click();
      for (const prepare of g.steps) {
        step++;
        await save(await prepare(page));
      }
    } catch (e) {
      failed.push(`${name} (${lang}, ${device}), paso ${step}: ${e.message.split('\n')[0]}`);
    } finally {
      await context.close();
    }
  }

  // Unas pocas a la vez, para no ahogar el equipo.
  const jobs = list.flatMap((entry) => ['es', 'en'].flatMap((lang) => Object.keys(DEVICES).map((device) => () => run(entry, lang, device))));
  await Promise.all(Array.from({ length: Math.min(6, availableParallelism()) }, async () => { while (jobs.length) await jobs.shift()(); }));
} finally {
  await browser.close();
  server.close();
}

if (failed.length) {
  console.error('✘ Hay guías que ya no coinciden con la app:\n' + failed.map((f) => '  - ' + f).join('\n'));
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
for (const [file, image] of done) writeFileSync(file, image);
console.log('✔ Capturas de las guías en ' + OUT);
