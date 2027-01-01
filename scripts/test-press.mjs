// Prueba del toque largo en las celdas del collage (con el dedo):
//   - mantener pulsado abre el menú y, al soltar sin moverse, el menú se queda abierto;
//   - mantener pulsado y arrastrar cierra el menú y lleva la foto a otra celda (se intercambian);
//   - con el ratón, el clic derecho sigue abriendo el menú.
// Los móviles Android mandan su propio «contextmenu» al mantener pulsado: la prueba lo imita.
//
//   npm run build && npm run test:press
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { chromium } from 'playwright-core';

const DIST = 'dist/tesela/browser';
if (!existsSync(`${DIST}/index.html`)) throw new Error('Falta la compilación: ejecuta antes «npm run build».');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = createServer((req, res) => {
  let file = DIST + decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (file.endsWith('/')) file += 'index.html';
  if (!existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? '✔' : '✘'} ${what}`);
  if (!ok) fails.push(what);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/', { waitUntil: 'networkidle' });

  // Tres fotos de colores distintos, hechas en el propio navegador.
  await page.evaluate(async () => {
    const input = document.querySelector('app-home input[type=file]');
    const dt = new DataTransfer();
    for (const [i, color] of ['#e0483e', '#3e8ee0', '#4ec46a'].entries()) {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 1200;
      const g = c.getContext('2d');
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      dt.items.add(new File([blob], `foto-${i + 1}.jpg`, { type: 'image/jpeg' }));
    }
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForSelector('app-editor .cell', { timeout: 30000 });
  await wait(1500);

  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const ids = () => page.$$eval('app-stage .cell', (els) => els.map((e) => e.dataset.id));
  const centre = async (i) => {
    const b = await (await page.$$('app-stage .cell'))[i].boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const menuOpen = () => page.$$eval('.ctx-menu', (e) => e.length > 0);
  const ghost = () => page.$$eval('.swap-ghost', (e) => e.length > 0);
  // Lo que hace Android al mantener pulsado: un «contextmenu» en el sitio del dedo.
  const androidContextMenu = ({ x, y }) =>
    page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })), [x, y]);
  const closeMenu = async () => {
    await page.evaluate(() => document.querySelector('.ctx-backdrop')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await wait(200);
  };

  // 1. Mantener pulsado y soltar sin moverse: menú abierto, nada intercambiado.
  const before = await ids();
  const a = await centre(0);
  await touch('touchStart', a.x, a.y);
  await wait(600);
  await androidContextMenu(a);
  await wait(150);
  check(await menuOpen(), 'al mantener pulsado sale el menú');
  await touch('touchEnd');
  await wait(300);
  check(await menuOpen(), 'al soltar sin moverse el menú se queda abierto');
  check(JSON.stringify(await ids()) === JSON.stringify(before), 'soltar sin moverse no cambia las fotos de sitio');
  await closeMenu();
  check(!(await menuOpen()), 'tocar fuera cierra el menú');

  // 2. Mantener pulsado y arrastrar a otra celda: el menú se cierra y las fotos se intercambian.
  const b = await centre(1);
  await touch('touchStart', a.x, a.y);
  await wait(600);
  await androidContextMenu(a);
  await wait(150);
  check(await menuOpen(), 'antes de arrastrar, el menú está abierto');
  for (let k = 1; k <= 8; k++) {
    await touch('touchMove', a.x + ((b.x - a.x) * k) / 8, a.y + ((b.y - a.y) * k) / 8);
    await wait(30);
  }
  await wait(150);
  check(!(await menuOpen()), 'al arrastrar, el menú se cierra');
  check(await ghost(), 'al arrastrar, la foto va con el dedo');
  await touch('touchEnd');
  await wait(500);
  const after = await ids();
  check(after[0] === before[1] && after[1] === before[0], `las dos fotos se intercambian (${before.slice(0, 2)} → ${after.slice(0, 2)})`);
  check(!(await menuOpen()), 'tras soltar no queda ningún menú abierto');

  // 3. Un arrastre normal (sin esperar) mueve la foto dentro de su celda, sin menú ni intercambio.
  const c = await centre(1);
  const ids2 = await ids();
  await touch('touchStart', c.x, c.y);
  await touch('touchMove', c.x + 30, c.y);
  await touch('touchMove', c.x + 60, c.y);
  await touch('touchEnd');
  await wait(300);
  check(!(await menuOpen()) && JSON.stringify(await ids()) === JSON.stringify(ids2), 'un arrastre rápido no abre el menú ni intercambia');

  // 4. Con el ratón, el clic derecho abre el menú.
  await wait(1600);
  await page.mouse.click(a.x, a.y, { button: 'right' });
  await wait(300);
  check(await menuOpen(), 'el clic derecho abre el menú');
  await page.keyboard.press('Escape');
  await wait(200);
  check(!(await menuOpen()), 'Escape cierra el menú');

  check(!errors.length, `sin errores en la página${errors.length ? ': ' + errors.join(' | ') : ''}`);
} finally {
  await browser.close();
  server.close();
}
if (fails.length) {
  console.error(`\n${fails.length} comprobación(es) fallida(s).`);
  process.exit(1);
}
console.log('\nToque largo: todo bien.');
