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

const H = (id: string, label: string, w: number, h: number, hole: HolderDef['hole'], body: (hole: string) => string): HolderDef => ({
  id,
  label,
  w,
  h,
  hole,
  body: body(holePath(hole)),
});

export const HOLDERS: HolderDef[] = [
  H('phone', 'Móvil', 300, 600, { x: 18, y: 18, w: 264, h: 564, r: 34 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 52)} ${ho}" fill="#16161a" fill-rule="evenodd"/><path d="${rr(3, 3, 294, 594, 49)}" fill="none" stroke="#4a4a52" stroke-width="3"/><rect x="112" y="30" width="76" height="22" rx="11" fill="#16161a"/><rect x="-4" y="140" width="5" height="54" rx="2" fill="#2a2a30"/><rect x="299" y="120" width="5" height="80" rx="2" fill="#2a2a30"/>`),
  H('phone-story', 'Móvil con historia', 300, 600, { x: 18, y: 18, w: 264, h: 564, r: 34 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 52)} ${ho}" fill="#f2f2f4" fill-rule="evenodd"/><rect x="112" y="30" width="76" height="22" rx="11" fill="#16161a"/><rect x="34" y="64" width="110" height="4" rx="2" fill="#fff"/><rect x="150" y="64" width="110" height="4" rx="2" fill="#fff" opacity=".5"/><circle cx="50" cy="92" r="14" fill="#fff"/><rect x="72" y="86" width="70" height="10" rx="5" fill="#fff"/><rect x="34" y="534" width="190" height="34" rx="17" fill="none" stroke="#fff" stroke-width="3"/><path d="M246 540 l14 10 l-14 10z" fill="#fff"/>`),
  H('polaroid', 'Polaroid', 300, 360, { x: 20, y: 20, w: 260, h: 260 }, (ho) =>
    `<path d="${rr(0, 0, 300, 360, 4)} ${ho}" fill="#fbfaf7" fill-rule="evenodd"/><text x="150" y="330" text-anchor="middle" font-family="Caveat" font-weight="700" font-size="34" fill="#3a3a3a">verano ☀</text>`),
  H('instant-wide', 'Instantánea ancha', 400, 300, { x: 20, y: 20, w: 360, h: 220 }, (ho) => `<path d="${rr(0, 0, 400, 300, 4)} ${ho}" fill="#fbfaf7" fill-rule="evenodd"/>`),
  H('slide', 'Diapositiva', 320, 320, { x: 60, y: 80, w: 200, h: 150, r: 6 }, (ho) =>
    `<path d="${rr(0, 0, 320, 320, 22)} ${ho}" fill="#efe9dc" fill-rule="evenodd"/><text x="160" y="56" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="20" fill="#7a6f5c">COLOR 200</text><text x="160" y="276" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="18" fill="#7a6f5c">24 · 2026</text>`),
  H('film', 'Fotograma', 400, 300, { x: 30, y: 50, w: 340, h: 200, r: 6 }, (ho) =>
    `<path d="${rr(0, 0, 400, 300)} ${ho}" fill="#121212" fill-rule="evenodd"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${14 + i * 44}" y="14" width="24" height="20" rx="4" fill="#f3efe6"/><rect x="${14 + i * 44}" y="266" width="24" height="20" rx="4" fill="#f3efe6"/>`).join('')}<text x="370" y="262" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="11" fill="#ffb347">24A ▸</text>`),
  H('tv', 'Tele antigua', 400, 360, { x: 44, y: 44, w: 250, h: 200, r: 40 }, (ho) =>
    `<path d="${rr(0, 0, 400, 300, 26)} ${ho}" fill="#a0612f" fill-rule="evenodd"/><path d="${rr(30, 30, 278, 228, 48)} ${ho}" fill="#2b2b2b" fill-rule="evenodd"/><circle cx="350" cy="80" r="22" fill="#d9c7a7"/><circle cx="350" cy="150" r="22" fill="#d9c7a7"/>${Array.from({ length: 5 }, (_, i) => `<rect x="326" y="${196 + i * 12}" width="48" height="5" rx="2" fill="#5a3418"/>`).join('')}<path d="M60 300 L40 356 M340 300 L360 356" stroke="#5a3418" stroke-width="12" stroke-linecap="round"/>`),
  H('laptop', 'Portátil', 480, 320, { x: 54, y: 24, w: 372, h: 232 }, (ho) =>
    `<path d="${rr(40, 10, 400, 260, 16)} ${ho}" fill="#1c1c20" fill-rule="evenodd"/><path d="M0 282 H480 L462 308 a10 10 0 0 1 -8 4 H26 a10 10 0 0 1 -8 -4Z" fill="#c7cad1"/><rect x="0" y="270" width="480" height="14" rx="4" fill="#dfe2e8"/><rect x="200" y="270" width="80" height="6" rx="3" fill="#aeb2ba"/>`),
  H('tablet', 'Tablet', 460, 340, { x: 28, y: 28, w: 404, h: 284, r: 12 }, (ho) => `<path d="${rr(0, 0, 460, 340, 32)} ${ho}" fill="#e8e9ec" fill-rule="evenodd"/><circle cx="14" cy="170" r="5" fill="#9aa0aa"/>`),
  H('browser', 'Navegador', 440, 320, { x: 0, y: 44, w: 440, h: 276 }, (ho) =>
    `<path d="${rr(0, 0, 440, 320, 14)} ${ho}" fill="#f3f3f5" fill-rule="evenodd"/><circle cx="22" cy="22" r="7" fill="#ff5f57"/><circle cx="44" cy="22" r="7" fill="#febc2e"/><circle cx="66" cy="22" r="7" fill="#28c840"/><rect x="96" y="11" width="300" height="22" rx="11" fill="#fff"/><text x="246" y="27" text-anchor="middle" font-family="Inter" font-size="12" fill="#8a8a93">tesela.malvioapps.com</text>`),
  H('window', 'Ventana', 300, 400, { x: 0, y: 0, w: 300, h: 400, path: 'M30 380 V150 a120 120 0 0 1 240 0 V380Z' }, (ho) =>
    `<path d="${rr(0, 0, 300, 400, 6)} ${ho}" fill="#f4efe6" fill-rule="evenodd"/><path d="M150 32 V380 M30 210 H270" stroke="#f4efe6" stroke-width="12"/><rect x="10" y="378" width="280" height="18" rx="4" fill="#d8cdb8"/>`),
  H('round', 'Ojo de buey', 320, 320, { x: 40, y: 40, w: 240, h: 240, path: 'M160 40 a120 120 0 1 1 -0.1 0Z' }, (ho) =>
    `<path d="M160 0 a160 160 0 1 1 -0.1 0Z ${ho}" fill="#b08d57" fill-rule="evenodd"/><circle cx="160" cy="160" r="130" fill="none" stroke="#7d5f33" stroke-width="10"/>${Array.from({ length: 8 }, (_, i) => `<circle cx="${160 + 145 * Math.cos((i * Math.PI) / 4)}" cy="${160 + 145 * Math.sin((i * Math.PI) / 4)}" r="6" fill="#e6cf9a"/>`).join('')}`),
  H('heart', 'Corazón', 320, 300, { x: 30, y: 30, w: 260, h: 240, path: heartPath(160, 158, 150) }, (ho) =>
    `<path d="${heartPath(160, 158, 188)} ${ho}" fill="#ff4d6d" fill-rule="evenodd"/><path d="${heartPath(160, 158, 168)}" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="8 8"/>`),
  H('star', 'Estrella', 320, 320, { x: 20, y: 20, w: 280, h: 280, path: starPath(160, 168, 130, 64) }, (ho) =>
    `<path d="${starPath(160, 168, 160, 84)} ${ho}" fill="#ffd166" fill-rule="evenodd" stroke="#ff9f1c" stroke-width="6" stroke-linejoin="round"/>`),
  H('museum', 'Marco de museo', 340, 420, { x: 50, y: 50, w: 240, h: 320 }, (ho) =>
    `<defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7d98a"/><stop offset=".5" stop-color="#b8862b"/><stop offset="1" stop-color="#f2cf73"/></linearGradient></defs><path d="${rr(0, 0, 340, 420, 6)} ${ho}" fill="url(#gold)" fill-rule="evenodd"/><path d="${rr(16, 16, 308, 388)}" fill="none" stroke="#8a5e14" stroke-width="4"/><path d="${rr(40, 40, 260, 340)}" fill="none" stroke="#fff3c4" stroke-width="3"/>${[
      [16, 16],
      [324, 16],
      [16, 404],
      [324, 404],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="#f7d98a" stroke="#8a5e14" stroke-width="3"/>`)
      .join('')}`),
  H('oval', 'Camafeo', 300, 380, { x: 40, y: 40, w: 220, h: 300, path: 'M150 40 a110 150 0 1 1 -0.1 0Z' }, (ho) =>
    `<path d="M150 0 a150 190 0 1 1 -0.1 0Z ${ho}" fill="#f0e6d6" fill-rule="evenodd"/><ellipse cx="150" cy="190" rx="132" ry="172" fill="none" stroke="#c4a777" stroke-width="5"/>${Array.from({ length: 24 }, (_, i) => `<circle cx="${150 + 141 * Math.cos((i * Math.PI) / 12)}" cy="${190 + 181 * Math.sin((i * Math.PI) / 12)}" r="5" fill="#c4a777"/>`).join('')}`),
  H('postcard', 'Postal', 460, 300, { x: 20, y: 20, w: 420, h: 260 }, (ho) =>
    `<path d="${rr(0, 0, 460, 300, 6)} ${ho}" fill="#fbf6ea" fill-rule="evenodd"/><rect x="360" y="36" width="64" height="76" fill="#fbf6ea" stroke="#d64545" stroke-width="3" stroke-dasharray="6 4"/><text x="392" y="82" text-anchor="middle" font-family="Space Mono" font-weight="700" font-size="16" fill="#d64545">50c</text><text x="40" y="262" font-family="Pacifico" font-size="36" fill="#fff" stroke="#d64545" stroke-width="1.5">Saludos desde…</text>`),
  H('ticket', 'Entrada', 460, 240, { x: 30, y: 30, w: 300, h: 180, r: 8 }, (ho) =>
    `<path d="M0 0 H460 V96 a24 24 0 0 0 0 48 V240 H0 V144 a24 24 0 0 0 0 -48Z ${ho}" fill="#ffd166" fill-rule="evenodd"/><path d="M356 16 V224" stroke="#1b1b1b" stroke-width="3" stroke-dasharray="8 8"/><text x="404" y="120" text-anchor="middle" font-family="Bebas Neue" font-size="34" fill="#1b1b1b" transform="rotate(90 404 120)">ADMIT ONE</text>`),
  H('stamp', 'Sello', 300, 360, { x: 34, y: 34, w: 232, h: 250 }, (ho) => {
    let holes = '';
    const c = (x: number, y: number) => `M${x - 9} ${y} a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0Z `;
    for (let i = 0; i <= 15; i++) holes += c((300 / 15) * i, 0) + c((300 / 15) * i, 360);
    for (let i = 1; i < 18; i++) holes += c(0, (360 / 18) * i) + c(300, (360 / 18) * i);
    return `<defs><clipPath id="stamp-edge"><rect width="300" height="360"/></clipPath></defs><path d="${rr(0, 0, 300, 360)} ${ho} ${holes}" fill="#fbfaf7" fill-rule="evenodd" clip-path="url(#stamp-edge)"/><text x="34" y="320" font-family="Space Mono" font-weight="700" font-size="20" fill="#2b2b2b">TESELA</text><text x="266" y="320" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="26" fill="#d64545">50c</text>`;
  }),
  H('torn', 'Papel rasgado', 340, 400, { x: 34, y: 34, w: 272, h: 300 }, (ho) => {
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
  H('chat', 'Mensaje', 360, 320, { x: 24, y: 24, w: 312, h: 236, r: 18 }, (ho) =>
    `<path d="M30 0 H330 a30 30 0 0 1 30 30 V254 a30 30 0 0 1 -30 30 H120 L70 320 L80 284 H30 a30 30 0 0 1 -30 -30 V30 a30 30 0 0 1 30 -30Z ${ho}" fill="#4cc9f0" fill-rule="evenodd"/><text x="330" y="276" text-anchor="end" font-family="Inter" font-size="13" fill="#fff">12:24 ✓✓</text>`),
  H('magazine', 'Portada de revista', 320, 420, { x: 0, y: 0, w: 320, h: 420 }, () =>
    `<text x="160" y="78" text-anchor="middle" font-family="Abril Fatface" font-size="76" fill="#ffffff" letter-spacing="-1">TESELA</text><text x="20" y="300" font-family="Bebas Neue" font-size="34" fill="#ffd166">EL VERANO</text><text x="20" y="332" font-family="Bebas Neue" font-size="34" fill="#ffffff">QUE NO OLVIDAREMOS</text><text x="20" y="396" font-family="Inter" font-weight="700" font-size="14" fill="#ffffff">Nº 24 · EDICIÓN ESPECIAL</text>`),

  H('mirrorless', 'Cámara mirrorless', 520, 340, { x: 40, y: 64, w: 330, h: 236, r: 6 }, (ho) =>
    `<path d="M0 60 a24 24 0 0 1 24 -24 H150 L170 8 H260 L280 36 H496 a24 24 0 0 1 24 24 V316 a24 24 0 0 1 -24 24 H24 a24 24 0 0 1 -24 -24Z ${ho}" fill="#202024" fill-rule="evenodd"/><path d="M36 60 H374 V304 H36Z ${ho}" fill="#0c0c0e" fill-rule="evenodd"/><rect x="190" y="16" width="50" height="16" rx="4" fill="#0c0c0e"/><ellipse cx="452" cy="30" rx="34" ry="10" fill="#3a3a40"/><ellipse cx="350" cy="30" rx="20" ry="8" fill="#9a9aa2"/><circle cx="452" cy="176" r="48" fill="#2c2c32"/><circle cx="452" cy="176" r="46" fill="none" stroke="#45454d" stroke-width="3"/><circle cx="452" cy="176" r="20" fill="#3a3a40"/><path d="M452 140 l-6 8 h12z M452 212 l-6 -8 h12z M416 176 l8 -6 v12z M488 176 l-8 -6 v12z" fill="#8a8a92"/><text x="452" y="181" text-anchor="middle" font-family="Inter" font-weight="700" font-size="12" fill="#c7c7cf">OK</text><circle cx="412" cy="96" r="14" fill="#2c2c32"/><path d="M407 90 l12 6 l-12 6z" fill="#c7c7cf"/><circle cx="492" cy="96" r="14" fill="#2c2c32"/><text x="492" y="100" text-anchor="middle" font-family="Inter" font-weight="700" font-size="10" fill="#c7c7cf">MENU</text><circle cx="412" cy="262" r="14" fill="#2c2c32"/><path d="M405 262 h14 M412 255 v14" stroke="#c7c7cf" stroke-width="3"/><circle cx="492" cy="262" r="14" fill="#2c2c32"/><path d="M486 256 l12 12 M498 256 l-12 12" stroke="#c7c7cf" stroke-width="3"/><circle cx="52" cy="78" r="5" fill="#ff3b30"/><text x="62" y="83" font-family="Space Mono" font-weight="700" font-size="13" fill="#fff">REC</text><text x="358" y="292" text-anchor="end" font-family="Space Mono" font-weight="700" font-size="12" fill="#fff">ISO 200 · f/2.8 · 1/250</text>`),
  H('compact', 'Cámara compacta', 480, 320, { x: 28, y: 30, w: 300, h: 230, r: 8 }, (ho) =>
    `<path d="${rr(0, 0, 480, 300, 28)} ${ho}" fill="#e9e6df" fill-rule="evenodd"/><path d="${rr(20, 22, 316, 246, 12)} ${ho}" fill="#1a1a1d" fill-rule="evenodd"/><circle cx="406" cy="70" r="24" fill="#d8d3c8"/><circle cx="406" cy="70" r="16" fill="#c9302c"/><circle cx="406" cy="160" r="40" fill="#d8d3c8"/><circle cx="406" cy="160" r="16" fill="#bfb9ad"/><path d="M406 128 v8 M406 184 v8 M374 160 h8 M430 160 h8" stroke="#6b665c" stroke-width="4" stroke-linecap="round"/><rect x="372" y="222" width="30" height="22" rx="6" fill="#d8d3c8"/><path d="M382 227 l12 6 l-12 6z" fill="#6b665c"/><rect x="412" y="222" width="30" height="22" rx="6" fill="#d8d3c8"/><path d="M420 233 h14" stroke="#6b665c" stroke-width="3"/><rect x="190" y="300" width="100" height="10" rx="4" fill="#cfcac0"/>`),
  H('camera-app', 'App de cámara', 300, 600, { x: 0, y: 70, w: 300, h: 400 }, (ho) =>
    `<path d="${rr(0, 0, 300, 600, 40)} ${ho}" fill="#000" fill-rule="evenodd"/><circle cx="40" cy="36" r="11" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M36 30 l4 6 h-6z" fill="#fff"/><text x="150" y="42" text-anchor="middle" font-family="Inter" font-weight="700" font-size="14" fill="#ffd166">● 4K</text><text x="262" y="42" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff">1×</text><text x="150" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#ffd166" letter-spacing="1">FOTO</text><text x="88" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff" opacity=".7" letter-spacing="1">VÍDEO</text><text x="212" y="500" text-anchor="middle" font-family="Inter" font-weight="700" font-size="13" fill="#fff" opacity=".7" letter-spacing="1">RETRATO</text><circle cx="150" cy="552" r="32" fill="none" stroke="#fff" stroke-width="4"/><circle cx="150" cy="552" r="25" fill="#fff"/><rect x="40" y="534" width="36" height="36" rx="8" fill="#3d405b" stroke="#fff" stroke-width="2"/><circle cx="242" cy="552" r="20" fill="#2a2a2e"/><path d="M232 548 a10 10 0 0 1 18 -4 M252 556 a10 10 0 0 1 -18 4" stroke="#fff" stroke-width="2.5" fill="none"/><path d="M250 540 v6 h-6 M234 564 v-6 h6" stroke="#fff" stroke-width="2.5" fill="none"/>`),
];
