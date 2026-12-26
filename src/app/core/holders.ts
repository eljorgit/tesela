import { tr } from './i18n';
/**
 * Marcos sueltos con hueco: se colocan donde quieras y dentro va una foto o un vídeo.
 * Dibujados en SVG propio. `hole` es la forma del hueco (en las mismas coordenadas que viewBox).
 */

export interface HolderDef {
  id: string;
  label: string;
  w: number;
  h: number;
  /** Hueco: rectángulo (con esquinas) o una forma libre. */
  hole: { x: number; y: number; w: number; h: number; r?: number; path?: string };
  /** Dibujo del marco (sin la foto). Deja libre el hueco. */
  body: string;
  /** Marco hecho con una imagen (foto generada, sin marcas): ruta dentro de la app. */
  img?: string;
  /** Más huecos, además del primero (cada uno con su foto). */
  holes?: HolderDef['hole'][];
  /** Tiene brillo, reflejo y sombras (se pueden quitar). */
  shine?: boolean;
}

const rr = (x: number, y: number, w: number, h: number, r = 0) =>
  r
    ? `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y}Z`
    : `M${x} ${y} H${x + w} V${y + h} H${x}Z`;

const heartPath = (cx: number, cy: number, s: number) => {
  const p = (x: number, y: number) => `${(cx + x * s).toFixed(1)} ${(cy + y * s).toFixed(1)}`;
  return `M${p(0, 0.75)} C${p(-0.6, 0.33)} ${p(-0.82, 0.02)} ${p(-0.82, -0.28)} C${p(-0.82, -0.56)} ${p(-0.6, -0.74)} ${p(-0.36, -0.74)} C${p(-0.18, -0.74)} ${p(-0.06, -0.64)} ${p(0, -0.52)} C${p(0.06, -0.64)} ${p(0.18, -0.74)} ${p(0.36, -0.74)} C${p(0.6, -0.74)} ${p(0.82, -0.56)} ${p(0.82, -0.28)} C${p(0.82, 0.02)} ${p(0.6, 0.33)} ${p(0, 0.75)}Z`;
};

const starPath = (cx: number, cy: number, r: number, ri: number, n = 5) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const q = i % 2 ? ri : r;
    d += `${i ? 'L' : 'M'}${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`;
  }
  return d + 'Z';
};

/** Forma del hueco como path. */
export function holePath(h: HolderDef['hole']) {
  return h.path ?? rr(h.x, h.y, h.w, h.h, h.r ?? 0);
}

interface Finish {
  /** Silueta del aparato o del marco (para el brillo y la sombra). */
  outer?: string;
  /** Reflejo de cristal sobre la foto. */
  glass?: boolean;
  /** Sombra interior en el borde del hueco (la foto queda «hundida»). */
  inset?: boolean;
}

/**
 * Acabado realista que se añade al final del dibujo (así no cambia el color principal):
 * brillo arriba y sombra abajo, reflejo en la pantalla y sombra interior en el hueco.
 */
function finish(id: string, w: number, h: number, hole: string, f: Finish) {
  let out = '';
  const defs: string[] = [];
  if (f.outer) {
    defs.push(
      `<linearGradient id="${id}-sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="white" stop-opacity=".28"/><stop offset=".35" stop-color="white" stop-opacity=".04"/><stop offset=".7" stop-color="black" stop-opacity="0"/><stop offset="1" stop-color="black" stop-opacity=".3"/></linearGradient>`,
    );
    out += `<path d="${f.outer} ${hole}" fill="url(#${id}-sh)" fill-rule="evenodd"/>`;
    // Canto: una línea clara arriba y oscura abajo.
    out += `<path d="${f.outer}" fill="none" stroke="white" stroke-opacity=".18" stroke-width="1.5"/>`;
  }
  defs.push(`<clipPath id="${id}-hc"><path d="${hole}"/></clipPath>`);
  if (f.inset) {
    defs.push(`<filter id="${id}-bl" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${Math.max(w, h) * 0.008}"/></filter>`);
    out += `<g clip-path="url(#${id}-hc)"><path d="${hole}" fill="none" stroke="black" stroke-opacity=".55" stroke-width="${Math.max(w, h) * 0.02}" filter="url(#${id}-bl)"/></g>`;
  }
  if (f.glass) {
    defs.push(
      `<linearGradient id="${id}-gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="white" stop-opacity=".22"/><stop offset=".42" stop-color="white" stop-opacity=".06"/><stop offset=".43" stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>`,
    );
    out += `<g clip-path="url(#${id}-hc)"><rect width="${w}" height="${h}" fill="url(#${id}-gl)"/></g>`;
  }
  return `<g class="fx">${out}<defs>${defs.join('')}</defs></g>`;
}

const H = (id: string, label: string, w: number, h: number, hole: HolderDef['hole'], body: (hole: string) => string, f?: Finish): HolderDef => ({
  id,
  get label() {
    return tr(label);
  },
  w,
  h,
  hole,
  body: body(holePath(hole)) + (f ? finish(id, w, h, holePath(hole), f) : ''),
  shine: !!f,
});

export const HOLDERS: HolderDef[] = [
  H('phone', 'HOLDERS.PHONE', 300, 600, { x: 18, y: 18, w: 264, h: 564, r: 34 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 52)} ${ho}" fill="#16161a" fill-rule="evenodd"/><path d="${rr(3, 3, 294, 594, 49)}" fill="none" stroke="#4a4a52" stroke-width="3"/><rect x="112" y="30" width="76" height="22" rx="11" fill="#16161a"/><rect x="-4" y="140" width="5" height="54" rx="2" fill="#2a2a30"/><rect x="299" y="120" width="5" height="80" rx="2" fill="#2a2a30"/>`, { outer: rr(0, 0, 300, 600, 52), glass: true, inset: true }),
  H('phone-story', 'HOLDERS.PHONE_WITH_STORY', 300, 600, { x: 18, y: 18, w: 264, h: 564, r: 34 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 52)} ${ho}" fill="#f2f2f4" fill-rule="evenodd"/><rect x="112" y="30" width="76" height="22" rx="11" fill="#16161a"/><rect x="34" y="64" width="110" height="4" rx="2" fill="#fff"/><rect x="150" y="64" width="110" height="4" rx="2" fill="#fff" opacity=".5"/><circle cx="50" cy="92" r="14" fill="#fff"/><rect x="72" y="86" width="70" height="10" rx="5" fill="#fff"/><rect x="34" y="534" width="190" height="34" rx="17" fill="none" stroke="#fff" stroke-width="3"/><path d="M246 540 l14 10 l-14 10z" fill="#fff"/>`, { outer: rr(0, 0, 300, 600, 52), glass: true }),
  H('polaroid', 'Polaroid', 300, 360, { x: 20, y: 20, w: 260, h: 260 }, (ho) =>
    `<path d="${rr(0, 0, 300, 360, 4)} ${ho}" fill="#fbfaf7" fill-rule="evenodd"/><text x="150" y="330" text-anchor="middle" font-family="Caveat" font-weight="700" font-size="34" fill="#3a3a3a">verano ☀</text>`, { outer: rr(0, 0, 300, 360, 4), inset: true }),
  H('instant-wide', 'HOLDERS.WIDE_INSTANT', 400, 300, { x: 20, y: 20, w: 360, h: 220 }, (ho) => `<path d="${rr(0, 0, 400, 300, 4)} ${ho}" fill="#fbfaf7" fill-rule="evenodd"/>`, { outer: rr(0, 0, 400, 300, 4), inset: true }),
  H('slide', 'HOLDERS.SLIDE', 320, 320, { x: 60, y: 80, w: 200, h: 150, r: 6 }, (ho) =>
    `<path d="${rr(0, 0, 320, 320, 22)} ${ho}" fill="#efe9dc" fill-rule="evenodd"/><text x="160" y="56" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="20" fill="#7a6f5c">COLOR 200</text><text x="160" y="276" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="18" fill="#7a6f5c">24 · 2026</text>`, { outer: rr(0, 0, 320, 320, 22), inset: true }),
  H('film', 'HOLDERS.FILM_FRAME', 400, 300, { x: 30, y: 50, w: 340, h: 200, r: 6 }, (ho) =>
    `<path d="${rr(0, 0, 400, 300)} ${ho}" fill="#121212" fill-rule="evenodd"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${14 + i * 44}" y="14" width="24" height="20" rx="4" fill="#f3efe6"/><rect x="${14 + i * 44}" y="266" width="24" height="20" rx="4" fill="#f3efe6"/>`).join('')}<text x="370" y="262" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="11" fill="#ffb347">24A ▸</text>`),
  H('tv', 'HOLDERS.OLD_TV', 400, 360, { x: 44, y: 44, w: 250, h: 200, r: 40 }, (ho) =>
    `<path d="${rr(0, 0, 400, 300, 26)} ${ho}" fill="#a0612f" fill-rule="evenodd"/><path d="${rr(30, 30, 278, 228, 48)} ${ho}" fill="#2b2b2b" fill-rule="evenodd"/><circle cx="350" cy="80" r="22" fill="#d9c7a7"/><circle cx="350" cy="150" r="22" fill="#d9c7a7"/>${Array.from({ length: 5 }, (_, i) => `<rect x="326" y="${196 + i * 12}" width="48" height="5" rx="2" fill="#5a3418"/>`).join('')}<path d="M60 300 L40 356 M340 300 L360 356" stroke="#5a3418" stroke-width="12" stroke-linecap="round"/>`, { outer: rr(0, 0, 400, 300, 26), glass: true, inset: true }),
  H('laptop', 'HOLDERS.LAPTOP', 480, 320, { x: 54, y: 24, w: 372, h: 232 }, (ho) =>
    `<path d="${rr(40, 10, 400, 260, 16)} ${ho}" fill="#1c1c20" fill-rule="evenodd"/><path d="M0 282 H480 L462 308 a10 10 0 0 1 -8 4 H26 a10 10 0 0 1 -8 -4Z" fill="#c7cad1"/><rect x="0" y="270" width="480" height="14" rx="4" fill="#dfe2e8"/><rect x="200" y="270" width="80" height="6" rx="3" fill="#aeb2ba"/>`, { outer: rr(40, 10, 400, 260, 16), glass: true, inset: true }),
  H('tablet', 'Tablet', 460, 340, { x: 28, y: 28, w: 404, h: 284, r: 12 }, (ho) => `<path d="${rr(0, 0, 460, 340, 32)} ${ho}" fill="#e8e9ec" fill-rule="evenodd"/><circle cx="14" cy="170" r="5" fill="#9aa0aa"/>`, { outer: rr(0, 0, 460, 340, 32), glass: true, inset: true }),
  H('browser', 'HOLDERS.BROWSER', 440, 320, { x: 0, y: 44, w: 440, h: 276 }, (ho) =>
    `<path d="${rr(0, 0, 440, 320, 14)} ${ho}" fill="#f3f3f5" fill-rule="evenodd"/><circle cx="22" cy="22" r="7" fill="#ff5f57"/><circle cx="44" cy="22" r="7" fill="#febc2e"/><circle cx="66" cy="22" r="7" fill="#28c840"/><rect x="96" y="11" width="300" height="22" rx="11" fill="#fff"/><text x="246" y="27" text-anchor="middle" font-family="Inter" font-size="12" fill="#8a8a93">tesela.malvioapps.com</text>`),
  H('window', 'HOLDERS.WINDOW', 300, 400, { x: 0, y: 0, w: 300, h: 400, path: 'M30 380 V150 a120 120 0 0 1 240 0 V380Z' }, (ho) =>
    `<path d="${rr(0, 0, 300, 400, 6)} ${ho}" fill="#f4efe6" fill-rule="evenodd"/><path d="M150 32 V380 M30 210 H270" stroke="#f4efe6" stroke-width="12"/><rect x="10" y="378" width="280" height="18" rx="4" fill="#d8cdb8"/>`),
  H('round', 'HOLDERS.PORTHOLE', 320, 320, { x: 40, y: 40, w: 240, h: 240, path: 'M160 40 a120 120 0 1 1 -0.1 0Z' }, (ho) =>
    `<path d="M160 0 a160 160 0 1 1 -0.1 0Z ${ho}" fill="#b08d57" fill-rule="evenodd"/><circle cx="160" cy="160" r="130" fill="none" stroke="#7d5f33" stroke-width="10"/>${Array.from({ length: 8 }, (_, i) => `<circle cx="${160 + 145 * Math.cos((i * Math.PI) / 4)}" cy="${160 + 145 * Math.sin((i * Math.PI) / 4)}" r="6" fill="#e6cf9a"/>`).join('')}`),
  H('heart', 'COMMON.HEART', 320, 300, { x: 30, y: 30, w: 260, h: 240, path: heartPath(160, 158, 150) }, (ho) =>
    `<path d="${heartPath(160, 158, 188)} ${ho}" fill="#ff4d6d" fill-rule="evenodd"/><path d="${heartPath(160, 158, 168)}" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="8 8"/>`),
  H('star', 'COMMON.STAR', 320, 320, { x: 20, y: 20, w: 280, h: 280, path: starPath(160, 168, 130, 64) }, (ho) =>
    `<path d="${starPath(160, 168, 160, 84)} ${ho}" fill="#ffd166" fill-rule="evenodd" stroke="#ff9f1c" stroke-width="6" stroke-linejoin="round"/>`),
  H('museum', 'HOLDERS.MUSEUM_FRAME', 340, 420, { x: 50, y: 50, w: 240, h: 320 }, (ho) =>
    `<defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7d98a"/><stop offset=".5" stop-color="#b8862b"/><stop offset="1" stop-color="#f2cf73"/></linearGradient></defs><path d="${rr(0, 0, 340, 420, 6)} ${ho}" fill="url(#gold)" fill-rule="evenodd"/><path d="${rr(16, 16, 308, 388)}" fill="none" stroke="#8a5e14" stroke-width="4"/><path d="${rr(40, 40, 260, 340)}" fill="none" stroke="#fff3c4" stroke-width="3"/>${[
      [16, 16],
      [324, 16],
      [16, 404],
      [324, 404],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="#f7d98a" stroke="#8a5e14" stroke-width="3"/>`)
      .join('')}`, { inset: true }),
  H('oval', 'HOLDERS.CAMEO', 300, 380, { x: 40, y: 40, w: 220, h: 300, path: 'M150 40 a110 150 0 1 1 -0.1 0Z' }, (ho) =>
    `<path d="M150 0 a150 190 0 1 1 -0.1 0Z ${ho}" fill="#f0e6d6" fill-rule="evenodd"/><ellipse cx="150" cy="190" rx="132" ry="172" fill="none" stroke="#c4a777" stroke-width="5"/>${Array.from({ length: 24 }, (_, i) => `<circle cx="${150 + 141 * Math.cos((i * Math.PI) / 12)}" cy="${190 + 181 * Math.sin((i * Math.PI) / 12)}" r="5" fill="#c4a777"/>`).join('')}`),
  H('postcard', 'HOLDERS.POSTCARD', 460, 300, { x: 20, y: 20, w: 420, h: 260 }, (ho) =>
    `<path d="${rr(0, 0, 460, 300, 6)} ${ho}" fill="#fbf6ea" fill-rule="evenodd"/><rect x="360" y="36" width="64" height="76" fill="#fbf6ea" stroke="#d64545" stroke-width="3" stroke-dasharray="6 4"/><text x="392" y="82" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="16" fill="#d64545">50c</text><text x="40" y="262" font-family="Pacifico" font-size="36" fill="#fff" stroke="#d64545" stroke-width="1.5">Saludos desde…</text>`, { outer: rr(0, 0, 460, 300, 6), inset: true }),
  H('ticket', 'HOLDERS.TICKET', 460, 240, { x: 30, y: 30, w: 300, h: 180, r: 8 }, (ho) =>
    `<path d="M0 0 H460 V96 a24 24 0 0 0 0 48 V240 H0 V144 a24 24 0 0 0 0 -48Z ${ho}" fill="#ffd166" fill-rule="evenodd"/><path d="M356 16 V224" stroke="#1b1b1b" stroke-width="3" stroke-dasharray="8 8"/><text x="404" y="120" text-anchor="middle" font-family="Bebas Neue" font-size="34" fill="#1b1b1b" transform="rotate(90 404 120)">ADMIT ONE</text>`),
  H('stamp', 'COMMON.STAMP', 300, 360, { x: 34, y: 34, w: 232, h: 250 }, (ho) => {
    let holes = '';
    const c = (x: number, y: number) => `M${x - 9} ${y} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0Z `;
    for (let i = 0; i <= 15; i++) holes += c((300 / 15) * i, 0) + c((300 / 15) * i, 360);
    for (let i = 1; i < 18; i++) holes += c(0, (360 / 18) * i) + c(300, (360 / 18) * i);
    return `<defs><clipPath id="stamp-edge"><rect width="300" height="360"/></clipPath></defs><path d="${rr(0, 0, 300, 360)} ${ho} ${holes}" fill="#fbfaf7" fill-rule="evenodd" clip-path="url(#stamp-edge)"/><text x="34" y="320" font-family="Space Mono" font-weight="700" font-size="20" fill="#2b2b2b">TESELA</text><text x="266" y="320" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="26" fill="#d64545">50c</text>`;
  }),
  H('torn', 'HOLDERS.TORN_PAPER', 340, 400, { x: 34, y: 34, w: 272, h: 300 }, (ho) => {
    // Bordes rasgados irregulares (siempre iguales: pseudoaleatorio con semilla fija).
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280) * 14;
    let d = `M0 ${rnd()}`;
    for (let x = 12; x <= 340; x += 12) d += ` L${x} ${rnd()}`;
    for (let y = 12; y <= 400; y += 12) d += ` L${340 - rnd()} ${y}`;
    for (let x = 328; x >= 0; x -= 12) d += ` L${x} ${400 - rnd()}`;
    for (let y = 388; y > 0; y -= 12) d += ` L${rnd()} ${y}`;
    return `<path d="${d}Z ${ho}" fill="#fffdf7" fill-rule="evenodd"/><text x="170" y="376" text-anchor="middle" font-family="Caveat" font-weight="700" font-size="30" fill="#3a3a3a">nuestro sitio ♡</text>`;
  }),
  H('chat', 'HOLDERS.MESSAGE', 360, 320, { x: 24, y: 24, w: 312, h: 236, r: 18 }, (ho) =>
    `<path d="M30 0 H330 a30 30 0 0 1 30 30 V254 a30 30 0 0 1 -30 30 H120 L70 320 L80 284 H30 a30 30 0 0 1 -30 -30 V30 a30 30 0 0 1 30 -30Z ${ho}" fill="#4cc9f0" fill-rule="evenodd"/><text x="330" y="276" text-anchor="end" font-family="Inter" font-size="13" fill="#fff">12:24 ✓✓</text>`),
  H('magazine', 'HOLDERS.MAGAZINE_COVER', 320, 420, { x: 0, y: 0, w: 320, h: 420 }, () =>
    `<text x="160" y="78" text-anchor="middle" font-family="Abril Fatface" font-size="76" fill="#ffffff" letter-spacing="-1">TESELA</text><text x="20" y="300" font-family="Bebas Neue" font-size="34" fill="#ffd166">EL VERANO</text><text x="20" y="332" font-family="Bebas Neue" font-size="34" fill="#ffffff">QUE NO OLVIDAREMOS</text><text x="20" y="396" font-family="Inter" font-weight="700" font-size="14" fill="#ffffff">Nº 24 · EDICIÓN ESPECIAL</text>`),

  H('mirrorless', 'HOLDERS.MIRRORLESS_CAMERA', 520, 340, { x: 40, y: 64, w: 330, h: 236, r: 6 }, (ho) =>
    `<path d="M0 60 a24 24 0 0 1 24 -24 H150 L170 8 H260 L280 36 H496 a24 24 0 0 1 24 24 V316 a24 24 0 0 1 -24 24 H24 a24 24 0 0 1 -24 -24Z ${ho}" fill="#202024" fill-rule="evenodd"/><path d="M36 60 H374 V304 H36Z ${ho}" fill="#0c0c0e" fill-rule="evenodd"/><rect x="190" y="16" width="50" height="16" rx="4" fill="#0c0c0e"/><ellipse cx="452" cy="30" rx="34" ry="10" fill="#3a3a40"/><ellipse cx="350" cy="30" rx="20" ry="8" fill="#9a9aa2"/><circle cx="452" cy="176" r="48" fill="#2c2c32"/><circle cx="452" cy="176" r="46" fill="none" stroke="#45454d" stroke-width="3"/><circle cx="452" cy="176" r="20" fill="#3a3a40"/><path d="M452 140 l-6 8 h12z M452 212 l-6 -8 h12z M416 176 l8 -6 v12z M488 176 l-8 -6 v12z" fill="#8a8a92"/><text x="452" y="181" text-anchor="middle" font-family="Inter" font-weight="700" font-size="12" fill="#c7c7cf">OK</text><circle cx="412" cy="96" r="14" fill="#2c2c32"/><path d="M407 90 l12 6 l-12 6z" fill="#c7c7cf"/><circle cx="492" cy="96" r="14" fill="#2c2c32"/><text x="492" y="100" text-anchor="middle" font-family="Inter" font-weight="700" font-size="10" fill="#c7c7cf">MENU</text><circle cx="412" cy="262" r="14" fill="#2c2c32"/><path d="M405 262 h14 M412 255 v14" stroke="#c7c7cf" stroke-width="3"/><circle cx="492" cy="262" r="14" fill="#2c2c32"/><path d="M486 256 l12 12 M498 256 l-12 12" stroke="#c7c7cf" stroke-width="3"/><circle cx="52" cy="78" r="5" fill="#ff3b30"/><text x="62" y="83" font-family="Space Mono" font-weight="700" font-size="13" fill="#fff">REC</text><text x="358" y="292" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="12" fill="#fff">ISO 200 · f/2.8 · 1/250</text>`, { outer: rr(0, 36, 520, 304, 24), glass: true, inset: true }),
  H('compact', 'HOLDERS.COMPACT_CAMERA', 480, 320, { x: 28, y: 30, w: 300, h: 230, r: 8 }, (ho) =>
    `<path d="${rr(0, 0, 480, 300, 28)} ${ho}" fill="#e9e6df" fill-rule="evenodd"/><path d="${rr(20, 22, 316, 246, 12)} ${ho}" fill="#1a1a1d" fill-rule="evenodd"/><circle cx="406" cy="70" r="24" fill="#d8d3c8"/><circle cx="406" cy="70" r="16" fill="#c9302c"/><circle cx="406" cy="160" r="40" fill="#d8d3c8"/><circle cx="406" cy="160" r="16" fill="#bfb9ad"/><path d="M406 128 v8 M406 184 v8 M374 160 h8 M430 160 h8" stroke="#6b665c" stroke-width="4" stroke-linecap="round"/><rect x="372" y="222" width="30" height="22" rx="6" fill="#d8d3c8"/><path d="M382 227 l12 6 l-12 6z" fill="#6b665c"/><rect x="412" y="222" width="30" height="22" rx="6" fill="#d8d3c8"/><path d="M420 233 h14" stroke="#6b665c" stroke-width="3"/><rect x="190" y="300" width="100" height="10" rx="4" fill="#cfcac0"/>`, { outer: rr(0, 0, 480, 300, 28), glass: true, inset: true }),
  H('camera-rear', 'HOLDERS.CAMERA_WITH_VIEWFINDER', 600, 520, { x: 66, y: 214, w: 328, h: 242, r: 3 }, (ho) =>
    `<defs><linearGradient id="cr-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2c30"/><stop offset="1" stop-color="#141416"/></linearGradient><linearGradient id="cr-m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9d9dc"/><stop offset=".5" stop-color="#8d8d92"/><stop offset="1" stop-color="#c4c4c8"/></linearGradient><radialGradient id="cr-l" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#9fb4d6"/><stop offset=".45" stop-color="#2a3550"/><stop offset="1" stop-color="#07080c"/></radialGradient><radialGradient id="cr-k" cx=".45" cy=".35" r=".75"><stop offset="0" stop-color="#3a3a3f"/><stop offset="1" stop-color="#121214"/></radialGradient><pattern id="cr-t" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.6" fill="#28282c"/></pattern></defs>` +
    `<rect x="250" y="26" width="100" height="20" rx="3" fill="url(#cr-m)"/><rect x="262" y="32" width="76" height="8" rx="2" fill="#3b3b40"/>` +
    `<rect x="416" y="114" width="108" height="20" rx="5" fill="#1b1b1e"/><rect x="430" y="100" width="80" height="22" rx="8" fill="#26262a"/>` +
    Array.from({ length: 13 }, (_, i) => `<path d="M${436 + i * 5.6} 102 v18" stroke="#3c3c42" stroke-width="2"/>`).join('') +
    `<path d="${'M20 150 Q20 130 40 130 H190 L212 44 H388 L410 130 H560 Q580 130 580 150 V482 Q580 502 560 502 H40 Q20 502 20 482 Z'} ${ho}" fill="url(#cr-b)" fill-rule="evenodd"/>` +
    `<path d="${rr(226, 58, 148, 96, 28)}" fill="#18181a"/><path d="${rr(240, 70, 120, 70, 18)}" fill="#0d0d0f"/>` +
    `<rect x="258" y="84" width="54" height="44" rx="6" fill="#050506"/><circle cx="285" cy="106" r="19" fill="url(#cr-l)"/><circle cx="279" cy="99" r="4" fill="#fff" opacity=".55"/><rect x="326" y="94" width="14" height="24" rx="3" fill="#050506"/>` +
    `<path d="${rr(48, 198, 364, 274, 12)} ${ho}" fill="#101012" fill-rule="evenodd"/><path d="${rr(58, 206, 344, 258, 6)} ${ho}" fill="#060607" fill-rule="evenodd"/>` +
    `<path d="${rr(428, 196, 74, 150, 22)}" fill="#1c1c1f"/><path d="${rr(428, 196, 74, 150, 22)}" fill="url(#cr-t)"/>` +
    `<circle cx="545" cy="214" r="19" fill="url(#cr-k)"/><path d="M545 205 v18 M537 209 l16 10 M537 219 l16 -10" stroke="#e8e8ea" stroke-width="2.2"/>` +
    `<circle cx="545" cy="272" r="19" fill="url(#cr-k)"/><rect x="536" y="265" width="18" height="14" rx="2" fill="none" stroke="#e8e8ea" stroke-width="2"/><path d="M536 272 h18 M545 265 v14" stroke="#e8e8ea" stroke-width="1.5"/>` +
    `<circle cx="478" cy="378" r="23" fill="url(#cr-k)"/><text x="478" y="383" font-family="Inter, sans-serif" font-size="12" font-weight="700" fill="#e8e8ea" text-anchor="middle">INFO</text>` +
    `<circle cx="522" cy="420" r="44" fill="#101012"/><circle cx="522" cy="420" r="40" fill="url(#cr-k)"/><circle cx="522" cy="420" r="18" fill="#1a1a1d" stroke="#333338"/><text x="522" y="425" font-family="Inter, sans-serif" font-size="11" font-weight="700" fill="#e8e8ea" text-anchor="middle">SET</text>` +
    `<path d="M522 386 l-5 7 h10Z M522 454 l-5 -7 h10Z M488 420 l7 -5 v10Z M556 420 l-7 -5 v10Z" fill="#cfcfd2"/>` +
    `<circle cx="462" cy="478" r="17" fill="url(#cr-k)"/><path d="M456 470 l13 8 l-13 8Z" fill="#e8e8ea"/>` +
    `<circle cx="544" cy="478" r="17" fill="url(#cr-k)"/><text x="544" y="482" font-family="Inter, sans-serif" font-size="9.5" font-weight="700" fill="#e8e8ea" text-anchor="middle">MENU</text>`,
    { outer: 'M20 150 Q20 130 40 130 H190 L212 44 H388 L410 130 H560 Q580 130 580 150 V482 Q580 502 560 502 H40 Q20 502 20 482 Z', glass: true, inset: true }),
  H('compact-rear', 'HOLDERS.COMPACT_CAMERA_BACK', 540, 340, { x: 34, y: 66, w: 290, h: 218, r: 3 }, (ho) =>
    `<defs><linearGradient id="cp-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2e2e32"/><stop offset="1" stop-color="#121214"/></linearGradient><linearGradient id="cp-m" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a8a90"/><stop offset=".5" stop-color="#e2e2e5"/><stop offset="1" stop-color="#7a7a80"/></linearGradient><radialGradient id="cp-k" cx=".45" cy=".35" r=".75"><stop offset="0" stop-color="#3c3c41"/><stop offset="1" stop-color="#101012"/></radialGradient></defs>` +
    `<rect x="300" y="10" width="64" height="26" rx="5" fill="url(#cp-m)"/>` + Array.from({ length: 10 }, (_, i) => `<path d="M${306 + i * 5.6} 12 v22" stroke="#6b6b70" stroke-width="1.4"/>`).join('') +
    `<rect x="250" y="22" width="34" height="12" rx="4" fill="#7b7b80"/>` +
    `<path d="${rr(0, 30, 540, 300, 18)} ${ho}" fill="url(#cp-b)" fill-rule="evenodd"/>` +
    `<path d="${rr(22, 54, 314, 242, 10)} ${ho}" fill="#0a0a0b" fill-rule="evenodd"/>` +
    Array.from({ length: 8 }, (_, i) => `<circle cx="${430 + (i % 4) * 14}" cy="${74 + Math.floor(i / 4) * 12}" r="2.6" fill="#050506"/>`).join('') +
    `<path d="M398 62 l-6 12 h6 l-4 10" stroke="#d8d8db" stroke-width="2" fill="none"/>` +
    `<circle cx="414" cy="134" r="20" fill="url(#cp-k)"/><rect x="404" y="127" width="20" height="14" rx="3" fill="#3fbf9f"/><circle cx="414" cy="134" r="4" fill="#101012"/>` +
    `<circle cx="484" cy="134" r="20" fill="url(#cp-k)"/><rect x="474" y="126" width="20" height="16" rx="2" fill="none" stroke="#7fb0ff" stroke-width="2"/><path d="M481 130 l8 4 l-8 4Z" fill="#7fb0ff"/>` +
    `<circle cx="449" cy="208" r="46" fill="#08080a"/><circle cx="449" cy="208" r="42" fill="url(#cp-k)"/><circle cx="449" cy="208" r="19" fill="#18181b" stroke="#36363b"/><text x="449" y="214" font-family="Inter, sans-serif" font-size="15" font-weight="800" fill="#f2f2f4" text-anchor="middle">OK</text>` +
    `<path d="M449 172 l-5 7 h10Z M449 244 l-5 -7 h10Z M413 208 l7 -5 v10Z M485 208 l-7 -5 v10Z" fill="#d0d0d3"/>` +
    `<circle cx="414" cy="286" r="20" fill="url(#cp-k)"/><text x="414" y="290" font-family="Inter, sans-serif" font-size="10" font-weight="700" fill="#f2f2f4" text-anchor="middle">MENU</text>` +
    `<circle cx="484" cy="286" r="20" fill="url(#cp-k)"/><path d="M477 280 h14 M480 280 v-3 h8 v3 M479 282 l1.5 12 h7 l1.5 -12" stroke="#f2f2f4" stroke-width="1.8" fill="none"/>`,
    { outer: rr(0, 30, 540, 300, 18), glass: true, inset: true }),
  { id: 'camera-photo', get label() { return tr('HOLDERS.REALISTIC_CAMERA'); }, w: 1400, h: 1022, hole: { x: 175.4, y: 429.2, w: 721.6, h: 481.4 }, body: '', img: 'frames/camara-original.webp' },
  { id: 'mirrorless-black-photo', get label() { return tr('HOLDERS.BLACK_MIRRORLESS'); }, w: 1400, h: 972, hole: { x: 234.2, y: 442.9, w: 627.9, h: 431.9 }, body: '', img: 'frames/mirrorless-negra.webp' },
  { id: 'camera-retro-photo', get label() { return tr('HOLDERS.RETRO_CAMERA'); }, w: 1400, h: 921, hole: { x: 164.2, y: 300.3, w: 732, h: 496.6 }, body: '', img: 'frames/camara-retro.webp' },
  { id: 'film-camera-photo', get label() { return tr('HOLDERS.FILM_CAMERA'); }, w: 1400, h: 860, hole: { x: 315.5, y: 366.9, w: 765.2, h: 346.9 }, body: '', img: 'frames/carrete.webp' },
  { id: 'compact-cream-photo', get label() { return tr('HOLDERS.CREAM_COMPACT'); }, w: 1400, h: 841, hole: { x: 118.1, y: 130.5, w: 811.1, h: 622.4 }, body: '', img: 'frames/compacta-crema.webp' },
  { id: 'photobooth-1', get label() { return tr('HOLDERS.PHOTO_BOOTH_1_PHOTO'); }, w: 1400, h: 1473, hole: { x: 85.0, y: 117.3, w: 1234.1, h: 926.6 }, body: '', img: 'frames/fotomaton-1.webp' },
  { id: 'photobooth-2', get label() { return tr('HOLDERS.PHOTO_BOOTH_PHOTOS', { p1: 2 }); }, w: 900, h: 1600, hole: { x: 54.6, y: 75.4, w: 790.9, h: 595.8 }, holes: [{ x: 59.8, y: 728.5, w: 788.3, h: 595.8 }], body: '', img: 'frames/fotomaton-2.webp' },
  { id: 'photobooth-3', get label() { return tr('HOLDERS.PHOTO_BOOTH_PHOTOS', { p1: 3 }); }, w: 640, h: 1600, hole: { x: 38.9, y: 51.9, w: 561.8, h: 424.6 }, holes: [{ x: 42.6, y: 517.3, w: 559.9, h: 422.7 }, { x: 42.6, y: 982.6, w: 559.9, h: 420.9 }], body: '', img: 'frames/fotomaton-3.webp' },
  { id: 'photobooth-4', get label() { return tr('HOLDERS.PHOTO_BOOTH_PHOTOS', { p1: 4 }); }, w: 500, h: 1600, hole: { x: 30.4, y: 40.5, w: 440.2, h: 328.7 }, holes: [{ x: 30.4, y: 402.5, w: 437.3, h: 324.3 }, { x: 30.4, y: 760.2, w: 437.3, h: 325.8 }, { x: 30.4, y: 1120.7, w: 440.2, h: 325.8 }], body: '', img: 'frames/fotomaton-4.webp' },
  { id: 'photobooth-5', get label() { return tr('HOLDERS.PHOTO_BOOTH_PHOTOS', { p1: 5 }); }, w: 413, h: 1600, hole: { x: 24.9, y: 34.4, w: 363.2, h: 265.9 }, holes: [{ x: 24.9, y: 327.6, w: 358.5, h: 265.9 }, { x: 26.1, y: 620.8, w: 358.5, h: 265.9 }, { x: 26.1, y: 913.9, w: 358.5, h: 265.9 }, { x: 26.1, y: 1205.9, w: 363.2, h: 267.1 }], body: '', img: 'frames/fotomaton-5.webp' },
  { id: 'plane-window', get label() { return tr('HOLDERS.PLANE_WINDOW'); }, w: 1200, h: 1600, hole: { x: 348.6, y: 456.2, w: 508.2, h: 700.7 }, body: '', img: 'frames/ventanilla.webp' },
  { id: 'album-page', get label() { return tr('HOLDERS.OLD_ALBUM'); }, w: 1400, h: 1050, hole: { x: 343.4, y: 285.3, w: 721, h: 492 }, body: '', img: 'frames/album.webp' },
  { id: 'crt-tv', get label() { return tr('HOLDERS.CRT_TV'); }, w: 1400, h: 1014, hole: { x: 137.7, y: 130.2, w: 906.5, h: 702.5 }, body: '', img: 'frames/tele-tubo.webp' },
  { id: 'compact-black-photo', get label() { return tr('HOLDERS.BLACK_COMPACT'); }, w: 1400, h: 893, hole: { x: 114, y: 118.4, w: 846.5, h: 679.8 }, body: '', img: 'frames/compacta-negra.webp' },
  H('camera-app', 'HOLDERS.CAMERA_APP', 300, 600, { x: 0, y: 70, w: 300, h: 400 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 40)} ${ho}" fill="#000" fill-rule="evenodd"/><circle cx="40" cy="36" r="11" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M36 30 l4 6 h-6z" fill="#fff"/><text x="150" y="42" text-anchor="middle" font-family="Inter" font-weight="700" font-size="14" fill="#ffd166">● 4K</text><text x="262" y="42" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff">1×</text><text x="150" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#ffd166" letter-spacing="1">FOTO</text><text x="88" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff" opacity=".7" letter-spacing="1">VÍDEO</text><text x="212" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff" opacity=".7" letter-spacing="1">RETRATO</text><circle cx="150" cy="552" r="32" fill="none" stroke="#fff" stroke-width="4"/><circle cx="150" cy="552" r="25" fill="#fff"/><rect x="40" y="534" width="36" height="36" rx="8" fill="#3d405b" stroke="#fff" stroke-width="2"/><circle cx="242" cy="552" r="20" fill="#2a2a2e"/><path d="M232 548 a10 10 0 0 1 18 -4 M252 556 a10 10 0 0 1 -18 4" stroke="#fff" stroke-width="2.5" fill="none"/><path d="M250 540 v6 h-6 M234 564 v-6 h6" stroke="#fff" stroke-width="2.5" fill="none"/>`),

];
