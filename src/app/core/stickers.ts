/**
 * Pegatinas decorativas dibujadas a mano en SVG (propias, sin licencias de terceros).
 * Cada una en un lienzo de 200×200; al ponerla se le añade un borde blanco tipo pegatina troquelada.
 */

import { tr } from './i18n';

const R = '#ff4d6d';
const P = '#ff8fab';
const Y = '#ffd166';
const O = '#ff9f1c';
const G = '#06d6a0';
const DG = '#2a9d8f';
const B = '#4cc9f0';
const N = '#1d3557';
const V = '#9b5de5';
const BR = '#8d5524';
const K = '#1b1b1b';
const W = '#ffffff';
const C = '#fff4e0';

const heart = 'M100 172 C40 130 18 98 18 68 C18 40 40 22 64 22 C82 22 94 32 100 44 C106 32 118 22 136 22 C160 22 182 40 182 68 C182 98 160 130 100 172Z';
const star = (cx: number, cy: number, r: number, ri: number, n = 5) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rr = i % 2 ? ri : r;
    d += `${i ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`;
  }
  return d + 'Z';
};
const sparkle = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r} C${cx + r * 0.12} ${cy - r * 0.12} ${cx + r * 0.12} ${cy - r * 0.12} ${cx + r} ${cy} C${cx + r * 0.12} ${cy + r * 0.12} ${cx + r * 0.12} ${cy + r * 0.12} ${cx} ${cy + r} C${cx - r * 0.12} ${cy + r * 0.12} ${cx - r * 0.12} ${cy + r * 0.12} ${cx - r} ${cy} C${cx - r * 0.12} ${cy - r * 0.12} ${cx - r * 0.12} ${cy - r * 0.12} ${cx} ${cy - r}Z`;
const petals = (cx: number, cy: number, n: number, len: number, wid: number, fill: string) =>
  Array.from({ length: n }, (_, i) => `<ellipse cx="${cx}" cy="${cy - len / 2}" rx="${wid}" ry="${len / 2}" fill="${fill}" transform="rotate(${(360 / n) * i} ${cx} ${cy})"/>`).join('');
const txt = (t: string, size: number, fill: string, y = 112, font = 'Inter', weight = 900, extra = '') =>
  `<text x="100" y="${y}" text-anchor="middle" font-family="${font}" font-weight="${weight}" font-size="${size}" fill="${fill}" ${extra}>${t}</text>`;

export interface StickerDef {
  id: string;
  label: string;
  group: string;
  svg: string;
}

/** `label` y `group` son claves de traducción (o el texto, si es igual en todos los idiomas). */
const S = (id: string, label: string, group: string, body: string): StickerDef => ({
  id,
  get label() {
    return tr(label);
  },
  group,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`,
});

export const STICKERS: StickerDef[] = [
  // ---- Amor ----
  S('heart', 'COMMON.HEART', 'STICKERS.LOVE', `<path d="${heart}" fill="${R}"/><path d="M52 50 C44 56 40 66 42 76" stroke="${W}" stroke-width="9" stroke-linecap="round" fill="none" opacity=".7"/>`),
  S('heart-pink', 'STICKERS.PINK_HEART', 'STICKERS.LOVE', `<path d="${heart}" fill="${P}"/><path d="${heart}" fill="none" stroke="${R}" stroke-width="6" transform="translate(100 100) scale(.62) translate(-100 -100)"/>`),
  S('hearts', 'COMMON.HEARTS', 'STICKERS.LOVE', `<path d="${heart}" fill="${R}" transform="translate(10 40) scale(.6)"/><path d="${heart}" fill="${P}" transform="translate(80 20) scale(.55) rotate(15 100 100)"/><path d="${heart}" fill="${O}" transform="translate(95 105) scale(.4) rotate(-12 100 100)"/>`),
  S('heart-arrow', 'STICKERS.LOVE_ARROW', 'STICKERS.LOVE', `<path d="${heart}" fill="${R}" transform="translate(20 20) scale(.8)"/><path d="M20 160 L180 40" stroke="${BR}" stroke-width="8" stroke-linecap="round"/><path d="M180 40 l-26 4 l10 10 l4 12z" fill="${Y}"/><path d="M20 160 l10 -20 M20 160 l20 -6 M32 151 l10 -20 M32 151 l20 -6" stroke="${R}" stroke-width="6" stroke-linecap="round"/>`),
  S('lips', 'STICKERS.KISS', 'STICKERS.LOVE', `<path d="M20 98 C40 64 70 60 100 80 C130 60 160 64 180 98 C160 140 130 150 100 150 C70 150 40 140 20 98Z" fill="${R}"/><path d="M24 98 C60 108 140 108 176 98 C140 116 60 116 24 98Z" fill="#b3123a"/><path d="M58 84 C66 80 76 80 82 84" stroke="${W}" stroke-width="6" stroke-linecap="round" fill="none" opacity=".6"/>`),
  S('love', 'LOVE', 'STICKERS.LOVE', `<rect x="14" y="58" width="172" height="84" rx="42" fill="${P}"/>${txt('LOVE', 52, W, 118)}`),
  S('xoxo', 'XOXO', 'STICKERS.LOVE', txt('XOXO', 58, R, 122, 'Pacifico', 400, `stroke="${W}" stroke-width="2"`)),

  // ---- Brillos ----
  S('sparkle', 'STICKERS.SPARKLE_2', 'STICKERS.SPARKLE', `<path d="${sparkle(100, 100, 86)}" fill="${Y}"/><path d="${sparkle(158, 42, 26)}" fill="${Y}"/><path d="${sparkle(44, 160, 18)}" fill="${Y}"/>`),
  S('star', 'COMMON.STAR', 'STICKERS.SPARKLE', `<path d="${star(100, 104, 90, 40)}" fill="${Y}" stroke="${O}" stroke-width="6" stroke-linejoin="round"/>`),
  S('stars', 'STICKERS.LITTLE_STARS', 'STICKERS.SPARKLE', `<path d="${star(70, 80, 54, 24)}" fill="${Y}"/><path d="${star(146, 136, 40, 18)}" fill="${O}"/><path d="${star(150, 50, 22, 10)}" fill="${Y}"/>`),
  S('burst', 'STICKERS.BURST', 'STICKERS.SPARKLE', `<path d="${star(100, 100, 94, 64, 14)}" fill="${O}"/><path d="${star(100, 100, 70, 48, 14)}" fill="${Y}"/>`),
  S('wow', 'WOW', 'STICKERS.SPARKLE', `<path d="${star(100, 100, 96, 70, 16)}" fill="${R}"/>${txt('WOW!', 40, W, 114)}`),
  S('new', 'NEW', 'STICKERS.SPARKLE', `<path d="${star(100, 100, 92, 76, 20)}" fill="${G}"/>${txt('NEW', 50, W, 117)}`),
  S('omg', 'OMG', 'STICKERS.SPARKLE', `<path d="M22 40 h156 a14 14 0 0 1 14 14 v76 a14 14 0 0 1 -14 14 h-96 l-36 30 l6 -30 h-30 a14 14 0 0 1 -14 -14 v-76 a14 14 0 0 1 14 -14z" fill="${V}"/>${txt('OMG', 54, W, 112)}`),

  // ---- Cielo ----
  S('sun', 'STICKERS.SUN', 'STICKERS.SKY', `${Array.from({ length: 12 }, (_, i) => `<rect x="94" y="6" width="12" height="34" rx="6" fill="${O}" transform="rotate(${i * 30} 100 100)"/>`).join('')}<circle cx="100" cy="100" r="52" fill="${Y}"/><circle cx="84" cy="94" r="6" fill="${K}"/><circle cx="116" cy="94" r="6" fill="${K}"/><path d="M82 114 Q100 130 118 114" stroke="${K}" stroke-width="6" fill="none" stroke-linecap="round"/>`),
  S('moon', 'STICKERS.MOON', 'STICKERS.SKY', `<path d="M128 24 A80 80 0 1 0 176 136 A64 64 0 1 1 128 24Z" fill="${Y}"/><path d="${star(152, 60, 16, 7)}" fill="${Y}"/><circle cx="62" cy="120" r="8" fill="${O}" opacity=".45"/><circle cx="52" cy="84" r="5" fill="${O}" opacity=".45"/>`),
  S('cloud', 'STICKERS.CLOUD', 'STICKERS.SKY', `<path d="M48 150 a34 34 0 0 1 4 -68 a44 44 0 0 1 84 -14 a36 36 0 0 1 20 82z" fill="${W}" stroke="${B}" stroke-width="6"/>`),
  S('rainbow', 'COMMON.RAINBOW', 'STICKERS.SKY', `${[R, O, Y, G, B, V].map((c, i) => `<path d="M${20 + i * 11} 150 A${80 - i * 11} ${80 - i * 11} 0 0 1 ${180 - i * 11} 150" stroke="${c}" stroke-width="12" fill="none"/>`).join('')}<path d="M10 160 a18 18 0 0 1 20 -24 a20 20 0 0 1 36 6 a14 14 0 0 1 4 26z" fill="${W}"/><path d="M130 160 a18 18 0 0 1 20 -24 a20 20 0 0 1 36 6 a14 14 0 0 1 4 26z" fill="${W}"/>`),
  S('bolt', 'STICKERS.LIGHTNING', 'STICKERS.SKY', `<path d="M116 10 L40 112 H94 L76 190 L160 80 H104Z" fill="${Y}" stroke="${O}" stroke-width="6" stroke-linejoin="round"/>`),
  S('snow', 'STICKERS.SNOWFLAKE', 'STICKERS.SKY', `<g stroke="${B}" stroke-width="10" stroke-linecap="round">${[0, 60, 120].map((a) => `<path d="M100 18 V182 M100 44 l-18 -16 M100 44 l18 -16 M100 156 l-18 16 M100 156 l18 16" transform="rotate(${a} 100 100)"/>`).join('')}</g>`),
  S('fire', 'STICKERS.FIRE', 'STICKERS.SKY', `<path d="M100 190 C50 190 30 150 40 116 C48 90 70 80 68 50 C90 64 96 84 94 96 C104 76 110 46 100 14 C150 40 172 92 166 134 C162 168 136 190 100 190Z" fill="${O}"/><path d="M100 188 C76 188 64 170 68 152 C72 136 86 130 86 112 C100 122 104 134 102 144 C112 134 116 120 114 106 C136 124 142 150 134 168 C128 182 116 188 100 188Z" fill="${Y}"/>`),

  // ---- Flores y plantas ----
  S('daisy', 'STICKERS.DAISY', 'COMMON.NATURE', `${petals(100, 100, 12, 76, 16, W)}<circle cx="100" cy="100" r="26" fill="${Y}"/>`),
  S('flower', 'STICKERS.FLOWER', 'COMMON.NATURE', `${petals(100, 100, 6, 74, 26, P)}<circle cx="100" cy="100" r="22" fill="${Y}"/>`),
  S('flower-blue', 'STICKERS.BLUE_FLOWER', 'COMMON.NATURE', `${petals(100, 100, 5, 80, 30, B)}<circle cx="100" cy="100" r="20" fill="${W}"/><circle cx="100" cy="100" r="10" fill="${Y}"/>`),
  S('tulip', 'STICKERS.TULIP', 'COMMON.NATURE', `<path d="M100 120 V190" stroke="${DG}" stroke-width="8"/><path d="M100 170 C70 160 60 140 62 120 C84 130 96 146 100 170Z" fill="${G}"/><path d="M60 40 L76 70 L100 36 L124 70 L140 40 C150 90 136 124 100 124 C64 124 50 90 60 40Z" fill="${R}"/>`),
  S('rose', 'STICKERS.ROSE', 'COMMON.NATURE', `<path d="M100 130 V192" stroke="${DG}" stroke-width="8"/><path d="M100 160 C120 150 136 150 150 158 C136 172 118 172 100 160Z" fill="${G}"/><circle cx="100" cy="82" r="58" fill="${R}"/><path d="M100 50 C130 54 136 86 118 100 C104 110 80 104 78 86 C76 70 90 64 100 70 C110 76 108 90 98 90" stroke="#b3123a" stroke-width="7" fill="none" stroke-linecap="round"/>`),
  S('leaf', 'STICKERS.LEAF', 'COMMON.NATURE', `<path d="M30 170 C30 80 90 24 178 22 C176 110 120 170 30 170Z" fill="${G}"/><path d="M30 170 C70 120 110 80 160 40" stroke="${DG}" stroke-width="6" fill="none" stroke-linecap="round"/>`),
  S('palm', 'STICKERS.PALM_TREE', 'COMMON.NATURE', `<path d="M92 192 C96 150 104 110 100 66" stroke="${BR}" stroke-width="14" fill="none" stroke-linecap="round"/><path d="M100 64 Q60 62 28 106 Q66 78 100 72Z" fill="${DG}"/><path d="M100 64 Q140 62 172 106 Q134 78 100 72Z" fill="${DG}"/><path d="M100 62 Q62 28 16 52 Q60 48 100 70Z" fill="${G}"/><path d="M100 62 Q138 28 184 52 Q140 48 100 70Z" fill="${G}"/><path d="M100 64 Q92 26 112 8 Q108 36 106 66Z" fill="${G}"/><circle cx="93" cy="74" r="8" fill="${BR}"/><circle cx="108" cy="75" r="8" fill="${BR}"/>`),
  S('cactus', 'Cactus', 'COMMON.NATURE', `<rect x="50" y="150" width="100" height="42" rx="6" fill="${O}"/><path d="M84 150 V44 a16 16 0 0 1 32 0 V150Z" fill="${G}"/><path d="M84 110 H64 a12 12 0 0 1 -12 -12 V74 a10 10 0 0 1 20 0 V92 H84" fill="${G}"/><path d="M116 96 H134 V66 a10 10 0 0 1 20 0 V90 a14 14 0 0 1 -14 14 H116" fill="${G}"/><path d="${star(100, 36, 14, 6)}" fill="${P}"/>`),
  S('butterfly', 'STICKERS.BUTTERFLY', 'STICKERS.ANIMALS', `<path d="M100 100 C70 30 20 30 24 70 C26 96 60 104 100 100Z" fill="${V}"/><path d="M100 100 C130 30 180 30 176 70 C174 96 140 104 100 100Z" fill="${V}"/><path d="M100 104 C70 110 40 130 50 156 C60 176 90 150 100 104Z" fill="${P}"/><path d="M100 104 C130 110 160 130 150 156 C140 176 110 150 100 104Z" fill="${P}"/><rect x="94" y="62" width="12" height="90" rx="6" fill="${K}"/><path d="M98 64 C92 44 84 36 76 34 M102 64 C108 44 116 36 124 34" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/>`),
  S('paw', 'STICKERS.PAW_PRINT', 'STICKERS.ANIMALS', `<ellipse cx="100" cy="132" rx="44" ry="38" fill="${BR}"/><ellipse cx="52" cy="84" rx="18" ry="24" fill="${BR}"/><ellipse cx="82" cy="54" rx="18" ry="24" fill="${BR}"/><ellipse cx="118" cy="54" rx="18" ry="24" fill="${BR}"/><ellipse cx="148" cy="84" rx="18" ry="24" fill="${BR}"/>`),

  // ---- Comida ----
  S('coffee', 'STICKERS.COFFEE', 'COMMON.FOOD', `<path d="M40 70 H150 L138 172 a14 14 0 0 1 -14 12 H66 a14 14 0 0 1 -14 -12Z" fill="${W}" stroke="${BR}" stroke-width="6"/><path d="M150 90 h12 a22 22 0 0 1 0 44 h-18" stroke="${BR}" stroke-width="10" fill="none"/><rect x="48" y="110" width="94" height="34" fill="${BR}"/><path d="M76 56 C70 44 84 36 78 22 M100 56 C94 44 108 36 102 22 M124 56 C118 44 132 36 126 22" stroke="#c9b8a8" stroke-width="6" fill="none" stroke-linecap="round"/>`),
  S('icecream', 'STICKERS.ICE_CREAM', 'COMMON.FOOD', `<path d="M60 100 L100 190 L140 100Z" fill="#e8b36b"/><path d="M70 110 L130 110 M76 126 L124 126 M84 142 L116 142" stroke="${BR}" stroke-width="4"/><circle cx="76" cy="90" r="28" fill="${P}"/><circle cx="124" cy="90" r="28" fill="${C}"/><circle cx="100" cy="58" r="30" fill="#7a4b2a"/><circle cx="100" cy="26" r="10" fill="${R}"/>`),
  S('cake', 'STICKERS.CAKE', 'COMMON.FOOD', `<rect x="34" y="96" width="132" height="80" rx="10" fill="${P}"/><path d="M34 112 C50 124 60 104 76 116 C92 128 104 104 120 116 C136 128 150 104 166 116 V96 H34Z" fill="${W}"/><rect x="94" y="40" width="12" height="56" rx="4" fill="${B}"/><path d="M100 14 C112 30 110 40 100 40 C90 40 88 30 100 14Z" fill="${O}"/><circle cx="60" cy="146" r="6" fill="${Y}"/><circle cx="100" cy="150" r="6" fill="${Y}"/><circle cx="140" cy="146" r="6" fill="${Y}"/>`),
  S('pizza', 'Pizza', 'COMMON.FOOD', `<path d="M100 190 L22 44 Q100 10 178 44Z" fill="${Y}"/><path d="M22 44 Q100 10 178 44 L170 60 Q100 30 30 60Z" fill="#e8a54b"/><circle cx="96" cy="80" r="14" fill="${R}"/><circle cx="72" cy="112" r="11" fill="${R}"/><circle cx="118" cy="122" r="11" fill="${R}"/><circle cx="100" cy="156" r="8" fill="${R}"/>`),
  S('cherry', 'STICKERS.CHERRIES', 'COMMON.FOOD', `<path d="M70 140 C80 90 100 50 140 26 M134 136 C130 90 132 56 140 26" stroke="${DG}" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M140 26 C150 40 170 44 186 38 C172 24 154 20 140 26Z" fill="${G}"/><circle cx="66" cy="150" r="34" fill="${R}"/><circle cx="136" cy="152" r="34" fill="${R}"/><circle cx="54" cy="140" r="8" fill="${W}" opacity=".6"/><circle cx="124" cy="142" r="8" fill="${W}" opacity=".6"/>`),
  S('lemon', 'STICKERS.LEMON', 'COMMON.FOOD', `<circle cx="100" cy="100" r="84" fill="${Y}"/><circle cx="100" cy="100" r="70" fill="#fff3b0"/>${Array.from({ length: 8 }, (_, i) => `<path d="M100 100 L100 38 A62 62 0 0 1 144 56Z" fill="${Y}" opacity=".85" transform="rotate(${i * 45} 100 100)"/>`).join('')}<circle cx="100" cy="100" r="8" fill="#fff3b0"/>`),
  S('drink', 'STICKERS.COCKTAIL', 'COMMON.FOOD', `<path d="M30 40 H170 L100 120Z" fill="${B}" opacity=".9"/><path d="M48 60 H152 L100 120Z" fill="${P}"/><path d="M100 120 V176 M66 182 H134" stroke="${N}" stroke-width="8" stroke-linecap="round"/><circle cx="150" cy="40" r="20" fill="${Y}"/><path d="M100 60 L140 14" stroke="${R}" stroke-width="5" stroke-linecap="round"/>`),

  // ---- Fiesta ----
  S('balloon', 'STICKERS.BALLOON', 'STICKERS.PARTY', `<ellipse cx="100" cy="80" rx="58" ry="68" fill="${R}"/><path d="M92 146 h16 l-8 10z" fill="${R}"/><path d="M100 156 C90 170 112 176 100 196" stroke="${K}" stroke-width="3" fill="none"/><ellipse cx="78" cy="56" rx="10" ry="18" fill="${W}" opacity=".5" transform="rotate(-20 78 56)"/>`),
  S('gift', 'STICKERS.GIFT', 'STICKERS.PARTY', `<rect x="34" y="80" width="132" height="104" rx="8" fill="${V}"/><rect x="26" y="62" width="148" height="34" rx="8" fill="${P}"/><rect x="90" y="62" width="20" height="122" fill="${Y}"/><path d="M100 62 C80 30 50 40 62 58 C70 68 90 64 100 62 C110 64 130 68 138 58 C150 40 120 30 100 62Z" fill="${Y}"/>`),
  S('party', 'STICKERS.PARTY_HAT', 'STICKERS.PARTY', `<path d="M100 14 L160 176 H40Z" fill="${B}"/><path d="M76 78 L124 78 M64 112 L136 112 M52 146 L148 146" stroke="${Y}" stroke-width="10"/><circle cx="100" cy="16" r="14" fill="${R}"/><path d="M30 176 C60 160 140 160 170 176 C140 192 60 192 30 176Z" fill="${P}"/>`),
  S('confetti', 'STICKERS.CONFETTI', 'STICKERS.PARTY', `${[
    [40, 40, R, 20],
    [140, 30, B, -30],
    [90, 80, Y, 45],
    [160, 110, G, 10],
    [40, 130, V, -40],
    [110, 160, O, 60],
    [70, 180, P, 0],
    [150, 170, Y, -20],
  ]
    .map(([x, y, c, r]) => `<rect x="${x}" y="${y}" width="26" height="12" rx="3" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`)
    .join('')}<circle cx="100" cy="30" r="7" fill="${G}"/><circle cx="30" cy="90" r="7" fill="${O}"/><circle cx="180" cy="60" r="7" fill="${R}"/><circle cx="120" cy="120" r="6" fill="${V}"/>`),
  S('crown', 'STICKERS.CROWN', 'STICKERS.PARTY', `<path d="M24 150 L16 52 L62 96 L100 34 L138 96 L184 52 L176 150Z" fill="${Y}" stroke="${O}" stroke-width="6" stroke-linejoin="round"/><rect x="24" y="150" width="152" height="24" rx="6" fill="${O}"/><circle cx="100" cy="122" r="12" fill="${R}"/><circle cx="58" cy="128" r="9" fill="${B}"/><circle cx="142" cy="128" r="9" fill="${G}"/>`),
  S('diamond', 'COMMON.DIAMOND', 'STICKERS.PARTY', `<path d="M40 70 L70 30 H130 L160 70 L100 176Z" fill="${B}"/><path d="M40 70 H160 M70 30 L86 70 L100 176 L114 70 L130 30 M86 70 L100 30 L114 70" stroke="${W}" stroke-width="5" fill="none" stroke-linejoin="round" opacity=".8"/>`),

  // ---- Viaje y cosas ----
  S('plane', 'STICKERS.PLANE', 'STICKERS.TRAVEL', `<path d="M20 110 L180 50 L150 160 L108 128 L86 168 L82 122Z" fill="${W}" stroke="${N}" stroke-width="6" stroke-linejoin="round"/><path d="M82 122 L180 50" stroke="${N}" stroke-width="6"/><path d="M14 170 C40 150 60 160 74 150" stroke="${N}" stroke-width="5" stroke-dasharray="8 10" fill="none" stroke-linecap="round"/>`),
  S('pin', 'STICKERS.LOCATION', 'STICKERS.TRAVEL', `<path d="M100 190 C60 130 36 106 36 76 a64 64 0 0 1 128 0 C164 106 140 130 100 190Z" fill="${R}"/><circle cx="100" cy="76" r="26" fill="${W}"/>`),
  S('globe', 'STICKERS.GLOBE', 'STICKERS.TRAVEL', `<circle cx="100" cy="100" r="82" fill="${B}"/><path d="M52 60 C70 50 90 58 92 74 C94 90 74 92 70 108 C66 124 50 120 44 104 C38 88 40 70 52 60Z M120 34 C140 40 160 60 166 84 C150 90 136 80 130 96 C124 112 140 124 132 140 C124 156 108 150 106 132 C104 114 112 100 104 86 C96 72 104 40 120 34Z" fill="${G}"/>`),
  S('camera', 'COMMON.CAMERA', 'STICKERS.TRAVEL', `<rect x="18" y="56" width="164" height="112" rx="16" fill="${K}"/><rect x="18" y="80" width="164" height="22" fill="#3a3a3a"/><path d="M66 56 l12 -20 h44 l12 20z" fill="${K}"/><circle cx="100" cy="114" r="40" fill="#3a3a3a" stroke="${W}" stroke-width="6"/><circle cx="100" cy="114" r="22" fill="${N}"/><circle cx="92" cy="106" r="7" fill="${W}" opacity=".7"/><rect x="146" y="66" width="22" height="10" rx="3" fill="${O}"/>`),
  S('music', 'STICKERS.MUSIC', 'STICKERS.TRAVEL', `<path d="M70 150 V46 L160 28 V130" stroke="${V}" stroke-width="12" fill="none" stroke-linejoin="round"/><path d="M70 66 L160 48" stroke="${V}" stroke-width="18"/><ellipse cx="52" cy="152" rx="26" ry="20" fill="${V}"/><ellipse cx="142" cy="132" rx="26" ry="20" fill="${V}"/>`),
  S('sunglasses', 'STICKERS.SUNGLASSES', 'STICKERS.TRAVEL', `<path d="M14 76 H186" stroke="${K}" stroke-width="10" stroke-linecap="round"/><path d="M22 76 H92 V96 a32 32 0 0 1 -32 32 H52 a32 32 0 0 1 -30 -34Z" fill="${K}"/><path d="M108 76 H178 V94 a32 32 0 0 1 -30 34 H140 a32 32 0 0 1 -32 -32Z" fill="${K}"/><path d="M36 86 L60 110 M124 86 L148 110" stroke="${W}" stroke-width="6" opacity=".5" stroke-linecap="round"/>`),
  S('smile', 'STICKERS.SMILEY', 'STICKERS.TRAVEL', `<circle cx="100" cy="100" r="84" fill="${Y}"/><ellipse cx="72" cy="84" rx="10" ry="16" fill="${K}"/><ellipse cx="128" cy="84" rx="10" ry="16" fill="${K}"/><path d="M58 118 Q100 162 142 118" stroke="${K}" stroke-width="10" fill="none" stroke-linecap="round"/>`),

  // ---- Notas y garabatos ----
  S('arrow', 'STICKERS.ARROW', 'STICKERS.DOODLES', `<path d="M24 150 C60 70 120 60 168 70" stroke="${W}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M140 44 L172 70 L138 92" stroke="${W}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),
  S('circle-scribble', 'COMMON.CIRCLE', 'STICKERS.DOODLES', `<path d="M150 50 C120 26 50 28 30 80 C14 124 60 168 116 160 C170 152 186 90 150 56 C130 38 96 36 80 40" stroke="${R}" stroke-width="8" fill="none" stroke-linecap="round"/>`),
  S('underline', 'STICKERS.UNDERLINE', 'STICKERS.DOODLES', `<path d="M14 90 C60 80 140 80 186 86 M30 112 C80 102 130 104 170 110" stroke="${Y}" stroke-width="12" fill="none" stroke-linecap="round"/>`),
  S('squiggle', 'STICKERS.SQUIGGLE', 'STICKERS.DOODLES', `<path d="M10 100 C30 60 50 60 60 100 S90 140 100 100 S130 60 140 100 S170 140 190 100" stroke="${P}" stroke-width="12" fill="none" stroke-linecap="round"/>`),
  S('bubble', 'STICKERS.SPEECH_BUBBLE', 'STICKERS.DOODLES', `<path d="M30 30 H170 a18 18 0 0 1 18 18 V124 a18 18 0 0 1 -18 18 H86 L52 176 L58 142 H30 a18 18 0 0 1 -18 -18 V48 a18 18 0 0 1 18 -18Z" fill="${W}" stroke="${K}" stroke-width="6"/><circle cx="64" cy="86" r="10" fill="${K}"/><circle cx="100" cy="86" r="10" fill="${K}"/><circle cx="136" cy="86" r="10" fill="${K}"/>`),
  S('tape', 'STICKERS.TAPE_STRIP', 'STICKERS.DOODLES', `<path d="M10 70 L190 58 L192 128 L12 142 L18 124 L8 108 L16 92Z" fill="${Y}" opacity=".85"/><path d="M10 70 L190 58 L191 80 L11 92Z" fill="${W}" opacity=".3"/>`),
  S('clip', 'STICKERS.PAPER_CLIP', 'STICKERS.DOODLES', `<path d="M84 180 V50 a26 26 0 0 1 52 0 V150 a16 16 0 0 1 -32 0 V60" stroke="#9aa4b2" stroke-width="10" fill="none" stroke-linecap="round"/>`),
  S('check', 'STICKERS.DONE', 'STICKERS.DOODLES', `<circle cx="100" cy="100" r="84" fill="${G}"/><path d="M58 102 L88 132 L146 70" stroke="${W}" stroke-width="18" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`),

  // ---- Más comida ----
  S('burger', 'STICKERS.BURGER', 'COMMON.FOOD', `<path d="M24 92 C24 40 176 40 176 92Z" fill="#e8a54b"/><circle cx="70" cy="62" r="4" fill="${C}"/><circle cx="100" cy="54" r="4" fill="${C}"/><circle cx="130" cy="62" r="4" fill="${C}"/><path d="M18 100 C40 92 60 112 80 100 C100 90 120 112 140 100 C160 90 172 104 182 100 L182 108 H18Z" fill="${G}"/><rect x="18" y="106" width="164" height="14" fill="${Y}"/><rect x="22" y="118" width="156" height="26" rx="12" fill="#6b3a1e"/><path d="M24 150 H176 C176 176 24 176 24 150Z" fill="#e8a54b"/>`),
  S('fries', 'STICKERS.FRIES', 'COMMON.FOOD', `${[52, 70, 88, 106, 124, 142].map((x, i) => `<rect x="${x}" y="${30 + (i % 3) * 10}" width="14" height="90" rx="3" fill="${Y}" transform="rotate(${(i - 2.5) * 4} ${x} 120)"/>`).join('')}<path d="M40 90 H160 L148 186 H52Z" fill="${R}"/><path d="M40 90 C70 110 130 110 160 90" fill="none" stroke="${W}" stroke-width="5"/><circle cx="100" cy="140" r="16" fill="${W}"/><path d="M92 140 l6 6 l10 -12" stroke="${R}" stroke-width="5" fill="none"/>`),
  S('donut', 'STICKERS.DONUT', 'COMMON.FOOD', `<circle cx="100" cy="100" r="82" fill="#e8a54b"/><path d="M100 26 C150 26 178 60 176 96 C172 120 160 110 150 122 C140 136 120 124 104 140 C88 154 70 132 52 138 C34 142 26 120 26 100 C26 60 56 26 100 26Z" fill="${P}"/><circle cx="100" cy="100" r="26" fill="#3d405b"/>${[[70, 52, 20], [124, 48, -30], [150, 84, 60], [54, 96, -50], [132, 120, 10], [86, 130, 70]].map(([x, y, r]) => `<rect x="${x}" y="${y}" width="14" height="5" rx="2.5" fill="${[B, Y, W, G, V, Y][(x as number) % 6]}" transform="rotate(${r} ${x} ${y})"/>`).join('')}`),
  S('sushi', 'Sushi', 'COMMON.FOOD', `<ellipse cx="100" cy="130" rx="74" ry="40" fill="${W}" stroke="#d9d9d9" stroke-width="4"/><path d="M28 116 C40 70 160 70 172 116 C150 104 50 104 28 116Z" fill="${O}"/><path d="M60 92 L76 108 M90 86 L106 104 M122 86 L136 104" stroke="${C}" stroke-width="5" stroke-linecap="round"/><rect x="88" y="104" width="24" height="64" fill="${K}"/>`),
  S('avocado', 'STICKERS.AVOCADO', 'COMMON.FOOD', `<path d="M100 18 C130 18 140 60 158 96 C178 136 152 186 100 186 C48 186 22 136 42 96 C60 60 70 18 100 18Z" fill="#3a7d44"/><path d="M100 32 C122 32 130 66 146 98 C162 132 142 172 100 172 C58 172 38 132 54 98 C70 66 78 32 100 32Z" fill="#c9e27a"/><circle cx="100" cy="124" r="30" fill="#8d5524"/><circle cx="90" cy="114" r="8" fill="${W}" opacity=".4"/>`),
  S('watermelon', 'STICKERS.WATERMELON', 'COMMON.FOOD', `<path d="M16 70 A84 84 0 0 0 184 70Z" fill="${G}"/><path d="M28 70 A72 72 0 0 0 172 70Z" fill="${W}"/><path d="M36 70 A64 64 0 0 0 164 70Z" fill="${R}"/>${[[70, 90], [100, 100], [130, 90], [86, 116], [116, 116]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="7" fill="${K}"/>`).join('')}`),
  S('taco', 'Taco', 'COMMON.FOOD', `<path d="M20 150 A80 80 0 0 1 180 150Z" fill="${Y}"/><path d="M34 140 C40 100 70 80 100 80 C130 80 160 100 166 140" fill="none" stroke="${G}" stroke-width="16" stroke-linecap="round"/><circle cx="70" cy="104" r="8" fill="${R}"/><circle cx="104" cy="94" r="8" fill="${R}"/><circle cx="136" cy="108" r="8" fill="${R}"/><path d="M20 150 A80 80 0 0 1 180 150" fill="none" stroke="#e8a54b" stroke-width="6"/>`),

  // ---- Retro ----
  S('cassette', 'STICKERS.CASSETTE', 'Retro', `<rect x="14" y="44" width="172" height="112" rx="12" fill="${N}"/><rect x="30" y="58" width="140" height="56" rx="8" fill="${Y}"/><rect x="58" y="74" width="84" height="26" rx="13" fill="${N}"/><circle cx="74" cy="87" r="9" fill="${W}"/><circle cx="126" cy="87" r="9" fill="${W}"/><path d="M50 156 L62 128 H138 L150 156Z" fill="#2b3d5c"/><rect x="34" y="62" width="60" height="6" rx="3" fill="${R}"/>`),
  S('vinyl', 'STICKERS.VINYL', 'Retro', `<circle cx="100" cy="100" r="86" fill="${K}"/><circle cx="100" cy="100" r="70" fill="none" stroke="#333" stroke-width="2"/><circle cx="100" cy="100" r="56" fill="none" stroke="#333" stroke-width="2"/><circle cx="100" cy="100" r="30" fill="${R}"/><circle cx="100" cy="100" r="5" fill="${W}"/><path d="M60 46 A64 64 0 0 1 120 38" stroke="${W}" stroke-width="5" fill="none" opacity=".35" stroke-linecap="round"/>`),

  // ---- Animales ----
  S('cat', 'STICKERS.CAT', 'STICKERS.ANIMALS', `<path d="M40 70 L46 20 L84 52 H116 L154 20 L160 70 C176 100 172 160 100 170 C28 160 24 100 40 70Z" fill="${O}"/><path d="M56 34 L78 54 M144 34 L122 54" stroke="${P}" stroke-width="8" stroke-linecap="round"/><ellipse cx="76" cy="104" rx="8" ry="12" fill="${K}"/><ellipse cx="124" cy="104" rx="8" ry="12" fill="${K}"/><path d="M94 126 h12 l-6 7z" fill="${P}"/><path d="M100 133 q-8 10 -18 4 M100 133 q8 10 18 4" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M30 120 H64 M30 134 H62 M170 120 H136 M170 134 H138" stroke="${K}" stroke-width="3"/>`),
  S('dog', 'STICKERS.PUPPY', 'STICKERS.ANIMALS', `<ellipse cx="100" cy="108" rx="64" ry="62" fill="#d9a066"/><path d="M40 60 C14 70 14 130 34 140 C50 120 52 90 46 64Z M160 60 C186 70 186 130 166 140 C150 120 148 90 154 64Z" fill="${BR}"/><ellipse cx="100" cy="134" rx="34" ry="26" fill="${C}"/><ellipse cx="78" cy="98" rx="8" ry="10" fill="${K}"/><ellipse cx="122" cy="98" rx="8" ry="10" fill="${K}"/><ellipse cx="100" cy="122" rx="12" ry="9" fill="${K}"/><path d="M100 132 v10 M100 142 q-10 8 -18 0 M100 142 q10 8 18 0" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M92 150 q8 18 16 0" fill="${R}"/>`),

  // ---- Temporadas ----
  S('xmas-tree', 'STICKERS.CHRISTMAS_TREE', 'STICKERS.SEASONS', `<path d="M100 18 L150 90 H124 L164 150 H36 L76 90 H50Z" fill="${DG}"/><rect x="88" y="150" width="24" height="32" fill="${BR}"/><path d="${star(100, 22, 18, 8)}" fill="${Y}"/><circle cx="84" cy="80" r="7" fill="${R}"/><circle cx="118" cy="104" r="7" fill="${Y}"/><circle cx="76" cy="128" r="7" fill="${B}"/><circle cx="130" cy="136" r="7" fill="${R}"/><circle cx="104" cy="130" r="6" fill="${W}"/>`),
  S('pumpkin', 'STICKERS.PUMPKIN', 'STICKERS.SEASONS', `<ellipse cx="66" cy="114" rx="44" ry="60" fill="${O}"/><ellipse cx="134" cy="114" rx="44" ry="60" fill="${O}"/><ellipse cx="100" cy="114" rx="40" ry="64" fill="#ffb347"/><path d="M100 52 C96 34 104 22 116 18" stroke="${DG}" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M70 96 l14 -14 l10 14z M130 96 l-14 -14 l-10 14z" fill="${K}"/><path d="M64 126 Q100 156 136 126 L126 132 L116 124 L106 134 L96 124 L86 134 L76 124Z" fill="${K}"/>`),
  S('snowman', 'STICKERS.SNOWMAN', 'STICKERS.SEASONS', `<circle cx="100" cy="140" r="48" fill="${W}" stroke="#cfe8f5" stroke-width="4"/><circle cx="100" cy="72" r="34" fill="${W}" stroke="#cfe8f5" stroke-width="4"/><rect x="70" y="20" width="60" height="26" rx="4" fill="${K}"/><rect x="60" y="42" width="80" height="8" rx="3" fill="${K}"/><circle cx="88" cy="68" r="4" fill="${K}"/><circle cx="112" cy="68" r="4" fill="${K}"/><path d="M100 76 l24 6 l-24 4z" fill="${O}"/><path d="M68 100 H132 L140 116 L124 110" stroke="${R}" stroke-width="10" fill="none" stroke-linejoin="round"/><circle cx="100" cy="128" r="5" fill="${K}"/><circle cx="100" cy="148" r="5" fill="${K}"/>`),
  S('saturn', 'STICKERS.PLANET', 'STICKERS.SKY', `<path d="M16 116 A86 22 0 0 1 184 84" fill="none" stroke="${Y}" stroke-width="10" transform="rotate(-16 100 100)" stroke-linecap="round"/><circle cx="100" cy="100" r="52" fill="${V}"/><path d="M58 80 C80 72 110 74 140 84 M54 114 C84 106 120 108 146 118" stroke="#b98cf0" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M184 84 A86 22 0 0 1 16 116" fill="none" stroke="${Y}" stroke-width="10" transform="rotate(-16 100 100)" stroke-linecap="round"/>`),

  // ---- Deporte ----
  S('ball', 'STICKERS.FOOTBALL', 'STICKERS.SPORTS', `<circle cx="100" cy="100" r="82" fill="${W}" stroke="${K}" stroke-width="5"/><path d="M100 70 L128 90 L118 122 H82 L72 90Z" fill="${K}"/><path d="M100 70 V30 M128 90 L164 76 M118 122 L140 154 M82 122 L60 154 M72 90 L36 76" stroke="${K}" stroke-width="5"/><path d="M78 24 L100 30 L122 24 M170 92 L164 76 L172 60 M152 160 L140 154 L126 170 M48 160 L60 154 L74 170 M30 92 L36 76 L28 60" stroke="${K}" stroke-width="5" fill="none"/>`),

  // ---- Palabras ----
  S('hola', 'STICKERS.HELLO', 'STICKERS.WORDS', `<rect x="16" y="62" width="168" height="76" rx="16" fill="${B}" transform="rotate(-6 100 100)"/>${txt('HOLA', 54, W, 120, 'Inter', 900, 'transform="rotate(-6 100 100)"')}`),
  S('yay', 'YAY!', 'STICKERS.WORDS', txt('YAY!', 66, Y, 124, 'Bangers', 400, `stroke="${O}" stroke-width="3"`)),
  S('bff', 'BFF', 'STICKERS.WORDS', `<path d="${heart}" fill="${P}"/>${txt('BFF', 48, W, 104)}`),
  S('gracias', 'STICKERS.THANK_YOU', 'STICKERS.WORDS', `${txt('gracias', 52, R, 116, 'Pacifico', 400)}<path d="${heart}" fill="${R}" transform="translate(140 26) scale(.18)"/>`),

  // ---- Más cielo ----
  S('rain', 'STICKERS.RAIN_CLOUD', 'STICKERS.SKY', `<path d="M48 120 a32 32 0 0 1 4 -64 a42 42 0 0 1 80 -12 a34 34 0 0 1 20 76z" fill="${W}" stroke="${B}" stroke-width="6"/>${[[64, 140], [100, 146], [136, 140], [82, 172], [118, 176]].map(([x, y]) => `<path d="M${x} ${y} q-8 14 0 18 q8 -4 0 -18z" fill="${B}"/>`).join('')}`),
  S('sun-cloud', 'STICKERS.SUN_AND_CLOUD', 'STICKERS.SKY', `<circle cx="120" cy="76" r="44" fill="${Y}"/>${Array.from({ length: 8 }, (_, i) => `<rect x="116" y="8" width="8" height="18" rx="4" fill="${O}" transform="rotate(${i * 45} 120 76)"/>`).join('')}<path d="M40 166 a28 28 0 0 1 4 -56 a36 36 0 0 1 70 -10 a30 30 0 0 1 18 66z" fill="${W}" stroke="#cfe8f5" stroke-width="5"/>`),
  S('storm', 'STICKERS.STORM', 'STICKERS.SKY', `<path d="M48 114 a32 32 0 0 1 4 -64 a42 42 0 0 1 80 -12 a34 34 0 0 1 20 76z" fill="#9aa4b2"/><path d="M104 110 L80 150 H100 L88 190 L128 140 H106 L120 110Z" fill="${Y}" stroke="${O}" stroke-width="4" stroke-linejoin="round"/>`),

  // ---- Árboles ----
  S('tree', 'STICKERS.TREE', 'COMMON.NATURE', `<rect x="90" y="120" width="20" height="66" rx="6" fill="${BR}"/><circle cx="100" cy="76" r="54" fill="${G}"/><circle cx="64" cy="104" r="34" fill="${G}"/><circle cx="136" cy="104" r="34" fill="${G}"/><circle cx="84" cy="62" r="12" fill="#3ae4b4" opacity=".6"/>`),
  S('pine', 'STICKERS.PINE_TREE', 'COMMON.NATURE', `<rect x="90" y="150" width="20" height="38" rx="4" fill="${BR}"/><path d="M100 12 L140 70 H120 L156 116 H130 L170 160 H30 L70 116 H44 L80 70 H60Z" fill="${DG}"/>`),

  // ---- Más animales ----
  S('bird', 'STICKERS.BIRD', 'STICKERS.ANIMALS', `<ellipse cx="96" cy="110" rx="62" ry="50" fill="${B}"/><path d="M60 100 C80 80 120 90 120 120 C100 140 70 130 60 100Z" fill="#2f9fd0"/><circle cx="132" cy="78" r="34" fill="${B}"/><circle cx="140" cy="72" r="7" fill="${K}"/><path d="M164 78 L190 86 L164 94Z" fill="${O}"/><path d="M34 108 L8 92 L18 120Z" fill="#2f9fd0"/><path d="M84 158 v20 M108 158 v20" stroke="${O}" stroke-width="5" stroke-linecap="round"/>`),
  S('fish', 'STICKERS.FISH', 'STICKERS.ANIMALS', `<path d="M150 100 C150 60 110 44 76 56 C50 66 34 86 30 100 C34 114 50 134 76 144 C110 156 150 140 150 100Z" fill="${O}"/><path d="M146 100 L190 66 L180 100 L190 134Z" fill="${Y}"/><circle cx="62" cy="92" r="9" fill="${W}"/><circle cx="60" cy="92" r="5" fill="${K}"/><path d="M96 62 C110 80 110 120 96 138 M120 70 C132 86 132 114 120 130" stroke="${Y}" stroke-width="6" fill="none"/>`),
  S('bunny', 'STICKERS.BUNNY', 'STICKERS.ANIMALS', `<ellipse cx="74" cy="50" rx="16" ry="44" fill="${W}" stroke="#e5e5e5" stroke-width="4"/><ellipse cx="126" cy="50" rx="16" ry="44" fill="${W}" stroke="#e5e5e5" stroke-width="4"/><ellipse cx="74" cy="52" rx="7" ry="30" fill="${P}"/><ellipse cx="126" cy="52" rx="7" ry="30" fill="${P}"/><circle cx="100" cy="124" r="58" fill="${W}" stroke="#e5e5e5" stroke-width="4"/><circle cx="80" cy="114" r="7" fill="${K}"/><circle cx="120" cy="114" r="7" fill="${K}"/><path d="M93 132 h14 l-7 8z" fill="${P}"/><circle cx="66" cy="136" r="9" fill="${P}" opacity=".5"/><circle cx="134" cy="136" r="9" fill="${P}" opacity=".5"/>`),
  S('ladybug', 'STICKERS.LADYBUG', 'STICKERS.ANIMALS', `<circle cx="100" cy="52" r="26" fill="${K}"/><ellipse cx="100" cy="116" rx="70" ry="66" fill="${R}"/><path d="M100 50 V182" stroke="${K}" stroke-width="5"/><circle cx="68" cy="96" r="12" fill="${K}"/><circle cx="132" cy="96" r="12" fill="${K}"/><circle cx="64" cy="140" r="10" fill="${K}"/><circle cx="136" cy="140" r="10" fill="${K}"/><path d="M88 30 C80 14 70 10 62 12 M112 30 C120 14 130 10 138 12" stroke="${K}" stroke-width="4" fill="none" stroke-linecap="round"/>`),

  // ---- Primavera y verano ----
  S('beach-umbrella', 'STICKERS.BEACH_UMBRELLA', 'STICKERS.SEASONS', `<path d="M100 40 V176" stroke="${BR}" stroke-width="8" stroke-linecap="round"/><path d="M20 100 A80 66 0 0 1 180 100 Q160 88 140 100 Q120 88 100 100 Q80 88 60 100 Q40 88 20 100Z" fill="${R}"/><path d="M60 100 Q70 50 100 34 Q130 50 140 100 Q120 88 100 100 Q80 88 60 100Z" fill="${W}"/><path d="M30 180 Q100 160 170 180" stroke="${Y}" stroke-width="10" fill="none" stroke-linecap="round"/>`),
  S('popsicle', 'STICKERS.ICE_POP', 'STICKERS.SEASONS', `<rect x="90" y="140" width="20" height="50" rx="8" fill="#e8b36b"/><path d="M54 70 a46 46 0 0 1 92 0 V146 a10 10 0 0 1 -10 10 H64 a10 10 0 0 1 -10 -10Z" fill="${P}"/><path d="M54 104 H146 V146 a10 10 0 0 1 -10 10 H64 a10 10 0 0 1 -10 -10Z" fill="${B}"/><path d="M74 60 V96" stroke="${W}" stroke-width="7" stroke-linecap="round" opacity=".6"/>`),
  S('easter-egg', 'STICKERS.EASTER_EGG', 'STICKERS.SEASONS', `<path d="M100 16 C146 16 170 94 170 128 C170 166 140 188 100 188 C60 188 30 166 30 128 C30 94 54 16 100 16Z" fill="${Y}"/><path d="M36 104 Q68 88 100 104 T164 104" stroke="${P}" stroke-width="12" fill="none"/><path d="M32 140 L52 124 L72 140 L92 124 L112 140 L132 124 L152 140 L168 128" stroke="${B}" stroke-width="9" fill="none" stroke-linejoin="round"/><circle cx="80" cy="64" r="8" fill="${G}"/><circle cx="118" cy="56" r="8" fill="${V}"/><circle cx="100" cy="168" r="8" fill="${R}"/>`),
  S('maple', 'STICKERS.AUTUMN_LEAF', 'STICKERS.SEASONS', `<path d="M100 14 L114 54 L140 40 L134 78 L172 70 L152 100 L182 116 L144 124 L152 158 L112 140 L104 176 H96 L88 140 L48 158 L56 124 L18 116 L48 100 L28 70 L66 78 L60 40 L86 54Z" fill="${O}"/><path d="M100 60 V194" stroke="#b5651d" stroke-width="6" stroke-linecap="round"/>`),
  S('blossom', 'STICKERS.SPRING_FLOWERS', 'STICKERS.SEASONS', `${petals(64, 76, 5, 50, 18, P)}<circle cx="64" cy="76" r="10" fill="${Y}"/>${petals(136, 92, 5, 46, 16, '#ffc2d4')}<circle cx="136" cy="92" r="9" fill="${Y}"/>${petals(96, 144, 5, 42, 15, P)}<circle cx="96" cy="144" r="8" fill="${Y}"/>`),

  // ---- Más deporte ----
  S('basketball', 'STICKERS.BASKETBALL', 'STICKERS.SPORTS', `<circle cx="100" cy="100" r="82" fill="${O}" stroke="${K}" stroke-width="5"/><path d="M18 100 H182 M100 18 V182 M42 42 C70 70 70 130 42 158 M158 42 C130 70 130 130 158 158" stroke="${K}" stroke-width="5" fill="none"/>`),
  S('tennis', 'STICKERS.TENNIS', 'STICKERS.SPORTS', `<circle cx="100" cy="100" r="80" fill="#d4e157"/><path d="M28 64 C70 76 74 124 28 136 M172 64 C130 76 126 124 172 136" stroke="${W}" stroke-width="8" fill="none" stroke-linecap="round"/>`),
  S('volleyball', 'STICKERS.VOLLEYBALL', 'STICKERS.SPORTS', `<circle cx="100" cy="100" r="82" fill="${W}" stroke="${N}" stroke-width="5"/><path d="M100 18 C80 60 84 90 100 100 C120 110 150 104 178 76 M100 100 C96 124 76 150 38 160 M100 100 C70 92 46 70 30 52" stroke="${N}" stroke-width="5" fill="none"/><path d="M100 18 C120 40 130 70 100 100" fill="${Y}" opacity=".8"/><path d="M100 100 C130 130 150 150 166 140 C176 124 182 100 178 76 C150 104 120 110 100 100Z" fill="${B}" opacity=".8"/>`),
  S('rugby', 'Rugby', 'STICKERS.SPORTS', `<ellipse cx="100" cy="100" rx="86" ry="50" fill="#8d4f2a" transform="rotate(-30 100 100)"/><path d="M60 124 L140 76" stroke="${W}" stroke-width="5" stroke-linecap="round"/>${[-2, -1, 0, 1, 2].map((i) => `<path d="M${100 + i * 12 - 6} ${100 - i * 7 - 10} l12 20" stroke="${W}" stroke-width="4" stroke-linecap="round"/>`).join('')}`),
  S('hockey', 'Hockey', 'STICKERS.SPORTS', `<path d="M40 30 L120 150 Q128 166 150 166 H176" stroke="#c48a4a" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M160 30 L80 150 Q72 166 50 166 H24" stroke="#d9a066" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="100" cy="178" rx="26" ry="10" fill="${K}"/><rect x="74" y="166" width="52" height="12" fill="${K}"/><ellipse cx="100" cy="166" rx="26" ry="10" fill="#3a3a3a"/>`),
  S('baseball', 'STICKERS.BASEBALL', 'STICKERS.SPORTS', `<circle cx="100" cy="100" r="80" fill="${W}" stroke="#d9d9d9" stroke-width="4"/><path d="M52 36 C80 70 80 130 52 164 M148 36 C120 70 120 130 148 164" stroke="${R}" stroke-width="5" fill="none"/>${[50, 70, 90, 110, 130, 150].map((y) => `<path d="M${y < 100 ? 62 + (y - 50) * 0.18 : 70 - (y - 110) * 0.2} ${y} l10 -4 M${y < 100 ? 138 - (y - 50) * 0.18 : 130 + (y - 110) * 0.2} ${y} l-10 -4" stroke="${R}" stroke-width="3"/>`).join('')}`),
];
