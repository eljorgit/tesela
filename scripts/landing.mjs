import { guides } from './guides.mjs';
import { guideLinks, guidePages, writeSitemap } from './publish-guides.mjs';
// Después de compilar: genera la portada en español («/») e inglés («/en/») con el texto de la
// página ya en el HTML (para buscadores y para verse antes de que cargue la app), los datos
// estructurados, el sitemap, robots.txt, la redirección de «/es/» y las ilustraciones de ejemplo
// (en docs/, que también usa el README). Todo texto: el repositorio no lleva binarios.
import { privacyPages, redirectOldPrivacy } from './privacy.mjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { buildExamples } from './examples.mjs';
import { fetchModels } from './models.mjs';
import { buildOg } from './og.mjs';

const DIST = 'dist/tesela/browser';
const SITE = (process.env.SITE_URL || 'https://tesela.malvioapps.com').replace(/\/$/, '');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

if (!existsSync(`${DIST}/index.html`)) {
  console.error('✖ No existe la compilación (dist). Ejecuta antes ng build.');
  process.exit(1);
}
const built = readFileSync(`${DIST}/index.html`, 'utf8');

// ---------------------------------------------------------------------------
// Ilustraciones: paisajes vectoriales dentro de collages (historia y carrusel).
// ---------------------------------------------------------------------------

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const SKIES = [
  ['#f9a66c', '#f6d6a8', '#7a4a6b', '#4b2f4f'], // atardecer
  ['#5ba4e6', '#cfe8f7', '#4f7d5a', '#2f5440'], // día
  ['#3b2a6b', '#8a6bb8', '#3d3566', '#221d3f'], // noche
  ['#f6c453', '#fdecc0', '#c98b4f', '#8a5a34'], // desierto
  ['#7fb7c9', '#e3f1f4', '#6b8f9c', '#3e5c66'], // niebla
  ['#ef7b7b', '#fbd0b0', '#8c4a5a', '#52293a'], // rosa
];

let gid = 0;
/** Un paisaje dentro del rectángulo (x, y, w, h), recortado a `clip`. */
function landscape(x, y, w, h, seed, clip) {
  const r = rng(seed * 7919 + 13);
  const [top, bottom, hill, far] = SKIES[seed % SKIES.length];
  const id = `g${gid++}`;
  const ridge = (base, amp, color, steps) => {
    let d = `M${x},${y + h}`;
    for (let i = 0; i <= steps; i++) {
      const px = x + (w * i) / steps;
      const py = y + h * base - amp * h * (0.3 + 0.7 * r()) * (i % 2 ? 1 : 0.55);
      d += ` L${px.toFixed(1)},${py.toFixed(1)}`;
    }
    return `<path d="${d} L${x + w},${y + h} Z" fill="${color}"/>`;
  };
  const sunX = x + w * (0.25 + 0.5 * r());
  const sunY = y + h * (0.22 + 0.2 * r());
  return (
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/>` +
    `<stop offset="1" stop-color="${bottom}"/></linearGradient></defs>` +
    `<g clip-path="url(#${clip})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${id})"/>` +
    `<circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${(Math.min(w, h) * 0.09).toFixed(1)}" fill="#fff8e7" opacity=".85"/>` +
    ridge(0.62, 0.22, far, 7) +
    ridge(0.8, 0.2, hill, 9) +
    `</g>`
  );
}

/** Collage de rectángulos (x, y, w, h en 0..1) en un lienzo W×H. */
function collage(W, H, cells, { gap = 0, bg = '#ffffff', seed = 0, round = 0, cuts = 0 } = {}) {
  gid = 0;
  let body = `<rect width="${W}" height="${H}" fill="${bg}"/>`;
  cells.forEach((c, i) => {
    const x = c[0] * W + gap / 2;
    const y = c[1] * H + gap / 2;
    const w = c[2] * W - gap;
    const h = c[3] * H - gap;
    const id = `c${seed}_${i}`;
    const shape = c[4] === 'circle'
      ? `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) / 2}"/>`
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}"/>`;
    body += `<clipPath id="${id}">${shape}</clipPath>` + landscape(x, y, w, h, seed + i, id);
  });
  for (let i = 1; i < cuts + 1; i++) {
    const cx = (W * i) / (cuts + 1);
    body += `<line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="#fff" stroke-width="3" stroke-dasharray="10 8" opacity=".9"/>`;
  }
  return body;
}

function svg(W, H, inner, radius = 28) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<clipPath id="frame"><rect width="${W}" height="${H}" rx="${radius}"/></clipPath>` +
    `<g clip-path="url(#frame)">${inner}</g></svg>`
  );
}

const ART = {
  'ejemplo-historia.svg': svg(540, 960, collage(540, 960, [[0, 0, 1, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]], { gap: 14, seed: 0 })),
  'ejemplo-formas.svg': svg(
    540,
    960,
    collage(540, 960, [[0.06, 0.04, 0.88, 0.48, 'circle'], [0.04, 0.55, 0.44, 0.42], [0.52, 0.55, 0.44, 0.42]], { gap: 10, seed: 2, bg: '#1d1b2e', round: 28 }),
  ),
  'ejemplo-cuadricula.svg': svg(
    540,
    960,
    collage(540, 960, [[0, 0, 0.5, 1 / 3], [0.5, 0, 0.5, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 0.5, 1 / 3], [0.5, 2 / 3, 0.5, 1 / 3]], { gap: 10, seed: 3, bg: '#f4efe6' }),
  ),
  'ejemplo-carrusel.svg': svg(
    1296,
    540,
    collage(1296, 540, [[0, 0, 1, 0.62], [0, 0.62, 1 / 3, 0.38], [1 / 3, 0.62, 1 / 3, 0.38], [2 / 3, 0.62, 1 / 3, 0.38]], { gap: 0, seed: 1, cuts: 2 }),
    20,
  ),
};

// Ejemplos con fotos reales (o, si no se pueden descargar, las ilustraciones) en JPG.
const realPhotos = await buildExamples(`${DIST}/docs`, ART);
// Modelos del encuadre inteligente.
const models = await fetchModels(`${DIST}/models`);
// Imagen para compartir el enlace (logo y nombre; la descripción la pone cada app debajo).
await buildOg(`${DIST}/icons`, 'og.png');

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

const T = {
  es: {
    path: '/',
    title: 'Crea collages de fotos y vídeos online gratis | Tesela',
    description:
      'Crea collages de fotos y vídeos para Instagram, TikTok, WhatsApp, Facebook y más: historias 9:16, posts y carruseles panorámicos. Gratis, sin registro y sin subir nada, hasta 4K.',
    h1: 'Collages de fotos y vídeos para tus redes',
    lead: 'Monta historias, posts y carruseles en un momento. Para Instagram, TikTok, WhatsApp, Facebook… o donde quieras.',
    cta: 'Empezar ahora',
    examples: 'Hecho con tesela',
    exampleAlts: ['Historia con una cámara retro y pegatinas', 'Tira de fotomatón con tres fotos', 'Historia con tres fotos de paisajes', 'Foto en una ventanilla de avión', 'Historia con una foto redonda', 'Tele antigua y álbum con fotos', 'Collage de cinco fotos', 'Carrusel panorámico de tres diapositivas'],
    featuresTitle: 'Todo lo que puedes hacer',
    features: [
      ['bi-grid-1x2', 'Diseños para 1 a 10 fotos', 'Decenas de diseños, barras que arrastras con el dedo y formas como círculos, corazones, ondas o cristal roto.'],
      ['bi-scissors', 'Quitar el fondo', 'Toca o rodea lo que quieres conservar, retócalo con el pincel y ponlo encima de todo.'],
      ['bi-camera', 'Marcos, pegatinas y textos', 'Más de 40 marcos con tu foto dentro (cámaras, teles, fotomatón…), casi 100 pegatinas y 28 tipos de letra.'],
      ['bi-film', 'Vídeos con sonido', 'Recorta cada vídeo, elige cuál suena y en qué momentos, y si se congela, se repite o cambia de velocidad.'],
      ['bi-layout-three-columns', 'Carruseles y varias historias', 'Posts de varias diapositivas en los que la imagen continúa, y muchas historias exportadas de una vez.'],
      ['bi-badge-4k', 'Calidad máxima', 'Exporta en la mejor calidad de tus archivos, hasta 4K, sin compresión extra.'],
      ['bi-bezier2', 'Movimiento', 'Zoom y desplazamiento suave dentro de cada foto para dar vida a la historia.'],
      ['bi-images', 'Fotos repetidas y parecidas', 'tesela encuentra las duplicadas y junta las parecidas para que elijas más rápido.'],
      ['bi-bookmark-star', 'Plantillas', 'Guarda tus diseños favoritos y compártelos con un enlace o un QR.'],
      ['bi-qr-code', 'Entre tus dispositivos', 'Pasa fotos o un proyecto empezado del móvil al ordenador con un QR, sin cables ni nubes.'],
      ['bi-sliders', 'Filtros y ajustes', 'Brillo, contraste, calidez, blanco y negro y filtros en cada foto, y fondos de color o desenfocados.'],
      ['bi-magic', 'Encuadre inteligente', 'Centra las caras y lo importante de cada foto con un toque.'],
    ],
    featuresMore: 'Ver todas las funciones',
    howTitle: 'Cómo funciona',
    how: [
      ['Elige', 'Historia o post, y las fotos y vídeos que quieras.'],
      ['Ajusta', 'Diseño, fondo, zoom, recortes y sonido, con los dedos.'],
      ['Exporta', 'Descárgalo o compártelo directamente en Instagram.'],
    ],
    privacyTitle: 'Tus fotos no salen de tu móvil',
    privacy:
      'tesela funciona entera en tu navegador. No hay cuentas ni servidores que reciban tus archivos: se abren, se editan y se exportan en tu propio dispositivo.',
    privacyLink: 'Privacidad y condiciones',
    faqTitle: 'Preguntas frecuentes',
    faq: [
      ['¿Puedo combinar fotos y vídeos en el mismo collage?', 'Sí. Selecciona ambos tipos de archivo, ajusta el recorte y el sonido de cada clip y exporta el resultado como vídeo.'],
      ['¿Es gratis?', 'Sí, es gratis, sin anuncios y sin marcas de agua.'],
      ['¿Sirve para TikTok, WhatsApp o Facebook?', 'Sí. Las historias en 9:16 valen para Stories de Instagram y Facebook, Reels, TikTok, Shorts y estados de WhatsApp. Los posts cuadrados o verticales, para cualquier publicación o carrusel.'],
      ['¿Se suben mis fotos a algún servidor?', 'No. Todo se procesa en tu dispositivo. Ni siquiera hace falta crear una cuenta.'],
      ['¿Qué tamaños usa?', 'Las historias son 9:16 (1080×1920 o más, hasta 4K). Los posts pueden ser cuadrados (1:1) o verticales (4:5 y 3:4).'],
      ['¿Cómo hago un carrusel panorámico?', 'Elige Post, sube el número de diapositivas y coloca una foto que cruce las líneas discontinuas. Al exportar sale una imagen por diapositiva; súbelas juntas y en orden.'],
      ['¿Funciona en iPhone y Android?', 'Sí, en cualquier navegador moderno. Para exportar vídeo hace falta un navegador actualizado (Safari, Chrome o Edge).'],
      ['¿Se puede instalar? ¿Funciona sin internet?', 'Sí. Desde el navegador, «Añadir a pantalla de inicio» o «Instalar aplicación», y se abre como una app. Una vez abierta con conexión, funciona sin internet; solo pasar archivos entre dispositivos necesita red.'],
    ],
    footerBy: 'Hecha por Jorge',
    footerTag: 'Collages de fotos y vídeos que se hacen en tu propio dispositivo.',
    photosCredit: 'Fotos de los ejemplos:',
    reportBug: 'Avisar de un fallo',
    exPrev: 'Ejemplos anteriores',
    exNext: 'Ejemplos siguientes',
    exRegion: 'Ejemplos hechos con tesela (desliza o usa las flechas)',
    other: { lang: 'en', label: 'English', href: 'en/' },
    ogLocale: 'es_ES',
    ogAlt: 'Logo de tesela',
  },
  en: {
    path: '/en/',
    title: 'Free Online Photo & Video Collage Maker | Tesela',
    description:
      'Make photo and video collages for Instagram, TikTok, WhatsApp, Facebook and more: 9:16 stories, posts and panoramic carousels. Free, no sign-up and no uploads, up to 4K.',
    h1: 'Photo and video collages for your socials',
    lead: 'Make stories, posts and carousels in no time. For Instagram, TikTok, WhatsApp, Facebook… or anywhere you like.',
    cta: 'Start now',
    examples: 'Made with tesela',
    exampleAlts: ['Story with a retro camera and stickers', 'Photo booth strip with three photos', 'Story with three landscape photos', 'Photo in a plane window', 'Story with a round photo', 'Old TV and album with photos', 'Five-photo collage', 'Three-slide panoramic carousel'],
    featuresTitle: 'Everything you can do',
    features: [
      ['bi-grid-1x2', 'Layouts for 1 to 10 photos', 'Dozens of layouts, bars you drag with your finger and shapes like circles, hearts, waves or broken glass.'],
      ['bi-scissors', 'Remove the background', 'Tap or circle what you want to keep, touch it up with the brush and put it on top of everything.'],
      ['bi-camera', 'Frames, stickers and text', 'Over 40 frames with your photo inside (cameras, TVs, photo booth…), almost 100 stickers and 28 fonts.'],
      ['bi-film', 'Videos with sound', 'Trim each video, choose which one plays sound and when, and whether it freezes, loops or changes speed.'],
      ['bi-layout-three-columns', 'Carousels and many stories', 'Multi-slide posts where the image continues, and lots of stories exported at once.'],
      ['bi-badge-4k', 'Top quality', 'Export at the best quality of your files, up to 4K, with no extra compression.'],
      ['bi-bezier2', 'Motion', 'Smooth zoom and pan inside each photo to bring your story to life.'],
      ['bi-images', 'Duplicate and similar photos', 'tesela finds duplicates and groups similar ones so you can choose faster.'],
      ['bi-bookmark-star', 'Templates', 'Save your favorite layouts and share them with a link or a QR code.'],
      ['bi-qr-code', 'Across your devices', 'Send photos or a project in progress from your phone to your computer with a QR code, no cables or cloud.'],
      ['bi-sliders', 'Filters and adjustments', 'Brightness, contrast, warmth, black and white and filters on each photo, and solid or blurred backgrounds.'],
      ['bi-magic', 'Smart framing', 'Center faces and what matters in each photo with one tap.'],
    ],
    featuresMore: 'See all features',
    howTitle: 'How it works',
    how: [
      ['Choose', 'Story or post, and the photos and videos you want.'],
      ['Adjust', 'Layout, background, zoom, trims and sound, with your fingers.'],
      ['Export', 'Download it or share it straight to Instagram.'],
    ],
    privacyTitle: 'Your photos never leave your phone',
    privacy:
      'tesela runs entirely in your browser. There are no accounts and no servers that receive your files: they are opened, edited and exported on your own device.',
    privacyLink: 'Privacy and terms',
    faqTitle: 'Frequently asked questions',
    faq: [
      ['Can I mix photos and videos in one collage?', 'Yes. Select both types of files, trim each clip, adjust its sound and export the result as a video.'],
      ['Is it free?', 'Yes, it is free, with no ads and no watermarks.'],
      ['Does it work for TikTok, WhatsApp or Facebook?', 'Yes. 9:16 stories work for Instagram and Facebook Stories, Reels, TikTok, Shorts and WhatsApp Status. Square or portrait posts work for any feed post or carousel.'],
      ['Are my photos uploaded to a server?', 'No. Everything is processed on your device. You do not even need an account.'],
      ['What sizes does it use?', 'Stories are 9:16 (1080×1920 or more, up to 4K). Posts can be square (1:1) or portrait (4:5 and 3:4).'],
      ['How do I make a panoramic carousel?', 'Choose Post, increase the number of slides and place a photo across the dashed lines. Export gives one image per slide; upload them together and in order.'],
      ['Does it work on iPhone and Android?', 'Yes, in any modern browser. Exporting video needs an up-to-date browser (Safari, Chrome or Edge).'],
      ['Can I install it? Does it work offline?', 'Yes. From your browser, use “Add to Home Screen” or “Install app” and it opens like an app. Once opened online, it works without internet; only sending files between devices needs a connection.'],
    ],
    footerBy: 'Made by Jorge',
    footerTag: 'Photo and video collages made on your own device.',
    photosCredit: 'Example photos:',
    reportBug: 'Report a bug',
    exPrev: 'Previous examples',
    exNext: 'Next examples',
    exRegion: 'Examples made with tesela (swipe or use the arrow keys)',
    other: { lang: 'es', label: 'Español', href: '../' },
    ogLocale: 'en_US',
    ogAlt: 'tesela logo',
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const examples = ['camara', 'fotomaton', 'historia', 'avion', 'formas', 'tele', 'cuadricula', 'carrusel'];

/** Pie de página, el mismo en toda la web. Queda fuera de la portada para no quitarlo al cambiar de página. */
function footerHtml(t) {
  return `
  <footer class="l-foot">
    <div class="l-foot-brand">
      <div class="l-foot-name"><div class="l-logo sm"><span></span><span></span><span></span><span></span></div> tesela</div>
      <p>${esc(t.footerTag)}</p>
      <p class="l-foot-by">${esc(t.footerBy)} · <a href="https://malvioapps.com" rel="noopener">MalvioApps</a></p>
    </div>
    <div class="l-foot-side">
      <nav class="l-foot-links">
        ${privacyLink(t, `<i class="bi bi-shield-lock"></i> ${esc(t.privacyLink)}`)}
        <a href="https://github.com/eljorgit/tesela" rel="noopener"><i class="bi bi-github"></i> GitHub</a>
        <a href="https://github.com/eljorgit/tesela/issues/new?labels=bug&body=${encodeURIComponent(`tesela ${pkg.version}`)}" rel="noopener"><i class="bi bi-bug"></i> ${esc(t.reportBug)}</a>
        <span class="l-ver">v${pkg.version}</span>
      </nav>
    </div>
    ${realPhotos ? `<p class="l-foot-credit">${esc(t.photosCredit)} <a href="https://wordpress.org/photos/" rel="noopener">WordPress Photo Directory</a> (CC0)</p>` : ''}
  </footer>`;
}

const PRIVACY = { es: '/privacidad/', en: '/en/privacy/' };
const privacyLink = (t, inner) =>
  `<a href="${PRIVACY[t.path === '/' ? 'es' : 'en']}" data-spa data-es="${PRIVACY.es}" data-en="${PRIVACY.en}">${inner}</a>`;

function landingHtml(t, prefix) {
  const ex = examples.map(name => 'ejemplo-' + name + '.jpg');
  return `
<div id="landing">
  <section class="l-sec">
    <h2>${esc(t.howTitle)}</h2>
    <ol class="l-steps">
      ${t.how.map(([h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('\n      ')}
    </ol>
  </section>
  <section class="l-sec">
    <h2>${esc(t.featuresTitle)}</h2>
    <div class="l-grid">
      ${t.features.slice(0, 6).map(([icon, h, p]) => `<div class="l-card"><i class="bi ${icon}"></i><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('\n      ')}
    </div>
    <details class="l-more">
      <summary>${esc(t.featuresMore)} <i class="bi bi-chevron-down"></i></summary>
      <div class="l-grid">
        ${t.features.slice(6).map(([icon, h, p]) => `<div class="l-card"><i class="bi ${icon}"></i><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('\n        ')}
      </div>
    </details>
  </section>
  <section class="l-sec">
    <h2>${esc(t.examples)}</h2>
    <div class="l-ex-wrap">
      <button class="l-ex-nav prev" type="button" aria-label="${esc(t.exPrev)}" onclick="this.parentNode.querySelector('.l-examples').scrollBy({left:-300,behavior:'smooth'})"><i class="bi bi-chevron-left"></i></button>
      <div class="l-examples" tabindex="0" role="region" aria-label="${esc(t.exRegion)}">
        ${ex.map((f, i) => !existsSync(DIST + "/docs/" + f) ? "" : `<picture class="${f.includes('carrusel') ? 'wide' : ''}"><source type="image/webp" srcset="${prefix}docs/${f.replace('.jpg', '.webp')}"><img src="${prefix}docs/${f}" alt="${esc(t.exampleAlts[i])}" loading="lazy" decoding="async" class="${f.includes('carrusel') ? 'wide' : ''}"></picture>`).join('\n        ')}
      </div>
      <button class="l-ex-nav next" type="button" aria-label="${esc(t.exNext)}" onclick="this.parentNode.querySelector('.l-examples').scrollBy({left:300,behavior:'smooth'})"><i class="bi bi-chevron-right"></i></button>
    </div>
  </section>
  <section class="l-sec">
    <h2>${t.path === '/' ? 'Guías prácticas' : 'Practical guides'}</h2>
    <nav class="l-guides">${guideLinks(t.path === '/' ? 'es' : 'en')}</nav>
  </section>
  <section class="l-sec l-privacy">
    <i class="bi bi-shield-lock"></i>
    <h2>${esc(t.privacyTitle)}</h2>
    <p>${esc(t.privacy)}</p>
    ${privacyLink(t, esc(t.privacyLink))}
  </section>
  <section class="l-sec">
    <h2>${esc(t.faqTitle)}</h2>
    <div class="l-faq">
      ${t.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n      ')}
    </div>
  </section>
  <p class="l-cta"><a href="#top" class="l-btn" onclick="event.preventDefault();window.scrollTo({top:0,behavior:'smooth'})">${esc(t.cta)}</a></p>
</div>`;
}

/** Lo que se ve antes de que arranque la app (y lo que lee un buscador sin JavaScript). */
function heroFallback(t) {
  return `<div class="l-hero" id="top"><div class="l-logo"><span></span><span></span><span></span><span></span></div><h1>${esc(t.h1)}</h1><p>${esc(t.lead)}</p></div>`;
}

const CSS = `
<style>
  html{scroll-behavior:smooth}
  body.home,body.page{overflow:auto;height:auto}
  body.home app-root{height:auto;min-height:100dvh}
  body.page app-root{height:auto}
  #landing,#page,.l-foot{display:none}
  body.home #landing,body.page #page{display:block}
  .l-hero{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;gap:14px}
  .l-hero h1{margin:0;font-size:clamp(32px,8.5vw,56px);line-height:1.04;letter-spacing:-.04em;max-width:640px}
  .l-hero p{margin:0;color:var(--muted);max-width:420px;line-height:1.5}
  .l-logo{display:grid;grid-template-columns:22px 14px;grid-template-rows:14px 22px;gap:4px}
  .l-logo span{background:var(--text);border-radius:4px}
  .l-logo span:nth-child(2),.l-logo span:nth-child(3){opacity:.45}
  #landing,#page{max-width:980px;margin:0 auto;padding:8px 22px 40px;line-height:1.55}
  #page{padding-top:92px}
  #page h1{margin:0;font-size:clamp(30px,7vw,46px);line-height:1.08;letter-spacing:-.04em;text-wrap:balance;outline:0}
  .p-hero{display:grid;gap:28px;align-items:center;padding:12px 0 44px}
  .p-copy{display:flex;flex-direction:column;align-items:flex-start;gap:16px;max-width:560px}
  .p-copy p{margin:0;color:var(--muted)}
  .p-tag{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border:1px solid var(--line);border-radius:999px;font-size:12px;font-weight:600;color:var(--muted)}
  .p-art{margin:0;display:grid;place-items:center}
  .p-art img{display:block;width:auto;height:auto;max-width:100%;max-height:min(420px,56vh);border-radius:18px;border:1px solid rgba(255,255,255,.08);box-shadow:0 18px 50px rgba(0,0,0,.55)}
  @media (min-width:900px){.p-hero{grid-template-columns:1.1fr 1fr;gap:40px}}
  .p-lead{max-width:640px;margin:0 auto;text-align:center;color:var(--muted)}
  .p-text{max-width:680px;margin:0 auto;padding-bottom:32px}
  .p-text h2{font-size:20px;letter-spacing:-.02em;margin:36px 0 8px;padding-top:28px;border-top:1px solid var(--line);scroll-margin-top:70px}
  .p-text p,.p-text li{color:#c4c4cc}
  .p-text li{margin-bottom:8px}
  .p-text ul{padding-left:20px}
  .p-text b{color:var(--text)}
  .p-text a{color:var(--text)}
  .p-text .p-date{margin:8px 0 0;color:var(--muted);font-size:13px}
  .l-sec{padding:44px 0;border-top:1px solid var(--line)}
  .l-sec h2{font-size:24px;letter-spacing:-.02em;margin:0 0 22px;text-align:center}
  .l-ex-wrap{position:relative}
  .l-examples{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:6px 4px 22px;scrollbar-width:thin;-webkit-overflow-scrolling:touch;border-radius:12px}
  .l-examples:focus-visible{outline:2px solid #fff;outline-offset:2px}
  .l-examples img{flex:0 0 auto;height:420px;width:auto;aspect-ratio:9/16;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.45);scroll-snap-align:center;object-fit:cover;background:var(--surface)}
  .l-examples img.wide{aspect-ratio:12/5}
  .l-examples picture{display:contents}
  .l-ex-nav{position:absolute;top:calc(50% - 30px);z-index:1;width:40px;height:40px;border-radius:50%;border:1px solid var(--line);background:rgba(20,20,24,.85);color:var(--text);display:grid;place-items:center;cursor:pointer;font-size:16px}
  .l-ex-nav.prev{left:-8px}
  .l-ex-nav.next{right:-8px}
  .l-more{margin-top:12px}
  .l-more summary{list-style:none;cursor:pointer;text-align:center;font-weight:600;padding:10px;color:var(--text)}
  .l-more summary::-webkit-details-marker{display:none}
  .l-more[open] summary{display:none}
  .l-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
  @media (max-width:760px){.l-grid{grid-template-columns:1fr 1fr}}
  .l-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px}
  .l-card i{font-size:22px}
  .l-card h3{margin:10px 0 6px;font-size:16px}
  .l-card p,.l-steps p,.l-faq p,.l-privacy p{margin:0;color:var(--muted);font-size:14px}
  .l-steps{list-style:none;counter-reset:s;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
  .l-steps li{counter-increment:s;padding:18px;border:1px solid var(--line);border-radius:16px}
  .l-steps li::before{content:counter(s);display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--text);color:var(--bg);font-weight:700;font-size:14px}
  .l-steps h3{margin:10px 0 4px;font-size:16px}
  .g-steps{list-style:none;counter-reset:s;padding:0;margin:0;display:grid;gap:16px}
  .g-steps li{counter-increment:s;display:grid;gap:18px;padding:18px;border:1px solid var(--line);border-radius:16px}
  .g-steps li>div::before{content:counter(s);display:inline-grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--text);color:var(--bg);font-weight:700;font-size:14px}
  .g-steps h3{margin:12px 0 6px;font-size:18px}
  .g-steps p{margin:0;color:var(--muted);font-size:15px}
  .g-steps figure{margin:0;min-width:0}
  .g-steps img{width:100%;height:auto;margin:0 auto;border-radius:12px;border:1px solid var(--line);background:var(--surface)}
  .g-steps .g-mobile{max-width:390px}
  .g-steps figcaption{margin-top:10px;text-wrap:balance;text-align:center;font-size:13px;color:#c4c4cc}
  @media (min-width:760px){.g-steps li{grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);gap:32px;align-items:center;padding:24px}}
  .g-pick{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:4px;width:max-content;max-width:100%;margin:0 auto 22px;padding:4px;border:1px solid var(--line);border-radius:999px}
  .g-pick legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .g-pick label{position:relative;cursor:pointer}
  .g-pick input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
  .g-pick span{display:flex;align-items:center;gap:7px;padding:9px 16px;border-radius:999px;font-size:14px;font-weight:600;color:var(--muted)}
  .g-pick input:focus-visible+span{outline:2px solid #fff;outline-offset:2px}
  /* Sin elegir nada, manda el dispositivo: con ratón, ordenador; al tacto, móvil. */
  .g-steps .g-mobile{display:block}
  .g-steps .g-desktop{display:none}
  .g-ui:not(:has([value=desktop]:checked)) [value=mobile]+span,.g-ui:has([value=desktop]:checked) [value=desktop]+span{background:var(--text);color:var(--bg)}
  .g-ui:has([value=desktop]:checked) .g-mobile{display:none}
  .g-ui:has([value=desktop]:checked) .g-desktop{display:block}
  @media (hover:hover) and (pointer:fine){
    .g-ui:not(:has(:checked)) .g-mobile{display:none}
    .g-ui:not(:has(:checked)) .g-desktop{display:block}
    .g-ui:not(:has(:checked)) [value=mobile]+span{background:none;color:var(--muted)}
    .g-ui:not(:has(:checked)) [value=desktop]+span{background:var(--text);color:var(--bg)}
  }
  .l-privacy{text-align:center}
  .l-privacy i{font-size:30px}
  .l-privacy h2{margin-top:10px}
  .l-privacy p{max-width:560px;margin:0 auto 12px}
  .l-privacy a,.l-foot a{color:var(--text)}
  .l-faq{max-width:680px;margin:0 auto;display:flex;flex-direction:column;gap:8px}
  .l-faq details{border:1px solid var(--line);border-radius:12px;padding:12px 16px}
  .l-faq summary{cursor:pointer;font-weight:600}
  .l-faq p{margin-top:8px}
  .l-cta{text-align:center;margin:20px 0 0}
  .l-guides{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:0 28px}
  .l-guides a{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:18px 0;border-top:1px solid var(--line);color:var(--text);text-decoration:none}
  .l-guides a:after{content:'→';color:var(--muted)}
  .l-guides a:hover{text-decoration:underline}
  .l-btn{display:inline-block;background:var(--text);color:var(--bg);padding:12px 22px;border-radius:12px;font-weight:600;text-decoration:none}
  .l-langs a{display:inline-flex;align-items:center;gap:6px}
  .l-langs svg{border-radius:2px}
  .l-foot{max-width:936px;margin:0 auto;padding-bottom:40px;line-height:1.55}
  @media (max-width:979px){.l-foot{margin:0 22px}}
  body.home .l-foot,body.page .l-foot{display:flex}
  .l-foot{flex-direction:column;align-items:center;text-align:center;gap:22px;font-size:13px;color:var(--muted);border-top:1px solid var(--line);padding-top:30px}
  .l-foot p{margin:0}
  .l-foot-name{display:flex;align-items:center;justify-content:center;gap:10px;color:var(--text);font-weight:700;font-size:17px;margin-bottom:6px}
  .l-logo.sm{grid-template-columns:11px 7px;grid-template-rows:7px 11px;gap:2px}
  .l-logo.sm span{border-radius:2px}
  .l-foot-by{margin-top:4px}
  .l-foot-links{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;align-items:center}
  .l-foot-links a,.l-ver{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid var(--line);border-radius:999px;text-decoration:none;color:var(--text);font-size:13px}
  .l-foot-links a:hover{background:var(--surface)}
  .l-ver{color:var(--muted);font-variant-numeric:tabular-nums;border-style:dashed}
  .l-foot-credit{width:100%;padding-top:16px;border-top:1px solid var(--line);font-size:11.5px;color:#a1a1aa}
  .l-foot-credit a,.l-foot-by a{color:#c4c4cc}
  @media (min-width:760px){.l-foot{flex-direction:row;flex-wrap:wrap;justify-content:space-between;align-items:center;text-align:left}.l-foot-brand{flex:1 1 260px}.l-foot-name{justify-content:flex-start}.l-foot-links{justify-content:flex-end}.l-foot-credit{text-align:center}}
  @media (max-width:600px){.l-examples img{height:360px}.l-ex-nav{display:none}.l-grid{grid-template-columns:1fr 1fr;gap:10px}.l-card{padding:14px}.l-card h3{font-size:14.5px}.l-card p{font-size:12.5px}}
</style>`;

/** Pares español → inglés de todos los textos de la portada (para cambiar de idioma sin recargar). */
function pairsOf(a, b, out = []) {
  if (typeof a === 'string' && typeof b === 'string') {
    if (a !== b) out.push([a, b]);
  } else if (Array.isArray(a) && Array.isArray(b)) {
    a.forEach((x, i) => pairsOf(x, b[i], out));
  } else if (a && b && typeof a === 'object') {
    for (const k of Object.keys(a)) if (k !== 'path' && k !== 'other' && k !== 'ogLocale') pairsOf(a[k], b[k], out);
  }
  return out;
}
const DICT = [...pairsOf(T.es, T.en), ['Guías prácticas', 'Practical guides'], ...guides.map(g => [g.es.title, g.en.title])];

const FLAGS = {
  es: '<svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true"><rect width="30" height="20" fill="#c60b1e"/><rect y="5" width="30" height="10" fill="#ffc400"/></svg>',
  en: '<svg viewBox="0 0 60 30" width="18" height="12" aria-hidden="true"><clipPath id="tb-uk"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath><path d="M0,0 v30 h60 v-30 z" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#tb-uk)" stroke="#C8102E" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></svg>',
};

/** La barra de arriba tal y como la pinta la app (src/app/shared/top-bar.ts), para verla antes de que arranque. */
function topBar(lang, alt) {
  const home = T[lang].path;
  const l = (k, name) =>
    `<a href="${alt[k]}" hreflang="${k}"${k === lang ? ' class="on" aria-current="true"' : ''} aria-label="${name}"><span class="flag">${FLAGS[k]}</span> ${k.toUpperCase()}</a>`;
  return (
    `<header class="t-bar"><div class="t-in"><a class="t-brand" href="${home}"><span class="t-logo"><span></span><span></span><span></span><span></span></span>tesela</a>` +
    `<nav><a class="t-start" href="${home}"><i class="bi bi-images"></i><span>${lang === 'es' ? 'Empezar' : 'Start'}</span></a>` +
    `<div class="t-lang" role="group" aria-label="${lang === 'es' ? 'Idioma' : 'Language'}">${l('es', 'ES · Español')}${l('en', 'EN · English')}</div></nav></div></header>`
  );
}

/**
 * Una página de la web: el HTML de la app con su cabecera, su contenido y el pie de siempre.
 * `alt` son sus direcciones en cada idioma; `body`, la clase (home o page) y `app`, lo que se ve hasta que arranca.
 */
function shell({ lang, alt, title, description, type = 'website', image = '/icons/og.png', imageAlt, jsonld, body, app, main }) {
  const t = T[lang];
  const url = SITE + alt[lang];
  const og = image === '/icons/og.png';
  const head = `
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="es" href="${SITE}${alt.es}">
  <link rel="alternate" hreflang="en" href="${SITE}${alt.en}">
  <link rel="alternate" hreflang="x-default" href="${SITE}${alt.es}">
  <meta property="og:type" content="${type}">
  <meta property="og:site_name" content="tesela">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${SITE}${image}">${og ? `
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:type" content="image/png">` : ''}
  <meta property="og:image:alt" content="${esc(imageAlt ?? t.ogAlt)}">
  <meta property="og:locale" content="${t.ogLocale}">
  <meta property="og:locale:alternate" content="${T[t.other.lang].ogLocale}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${SITE}${image}">
  <meta name="twitter:image:alt" content="${esc(imageAlt ?? t.ogAlt)}">${jsonld ? `
  <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}${CSS}
  <script>window.__teselaDict=${JSON.stringify(DICT).replace(/</g, '\\u003c')};</script>
</head>`;
  const up = '../'.repeat(alt[lang].split('/').filter(Boolean).length) || './';
  // Con funciones: un «$» en los textos no se toma por un patrón de reemplazo.
  return built
    .replace(/<html lang="[^"]*"/, () => `<html lang="${lang}"`)
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace('</head>', () => head)
    .replace(/<base href="[^"]*">/, () => `<base href="${up}">`)
    .replace(/<body([^>]*)>/, (m, a) => `<body${a.includes('class=') ? a.replace('class="', `class="${body} `) : `${a} class="${body}"`}>`)
    .replace(/<app-root>\s*<\/app-root>/, () => `<app-root>${app}</app-root>${main}${footerHtml(t)}`);
}

function write(path, html) {
  mkdirSync(DIST + path, { recursive: true });
  writeFileSync(`${DIST}${path}index.html`, html);
}

function homePage(lang) {
  const t = T[lang];
  const url = SITE + t.path;
  const jsonld = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'tesela',
      url,
      description: t.description,
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web, iOS, Android, Windows, macOS',
      inLanguage: lang,
      softwareVersion: pkg.version,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
      author: { '@type': 'Organization', name: 'MalvioApps', url: 'https://malvioapps.com' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: t.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];
  return shell({
    lang,
    alt: { es: '/', en: '/en/' },
    title: t.title,
    description: t.description,
    jsonld,
    body: 'home',
    app: heroFallback(t),
    main: landingHtml(t, lang === 'es' ? '' : '../'),
  });
}

/** Una guía o la privacidad: la barra de arriba, el texto (#page) y el pie. */
const textPage = (p) => shell({ ...p, body: 'page', app: topBar(p.lang, p.alt), main: `\n<main id="page" data-no-tr>${p.html}</main>` });

for (const lang of ['es', 'en']) write(T[lang].path, homePage(lang));

// «/es/» lleva a «/» (una sola dirección por idioma).
mkdirSync(`${DIST}/es`, { recursive: true });
writeFileSync(
  `${DIST}/es/index.html`,
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>tesela</title>` +
    `<link rel="canonical" href="${SITE}/"><meta http-equiv="refresh" content="0; url=../">` +
    `<script>location.replace('../' + location.search + location.hash)</script></head>` +
    `<body><a href="../">tesela</a></body></html>`,
);

for (const p of privacyPages()) write(p.alt[p.lang], textPage(p));
redirectOldPrivacy(DIST, SITE);
const altText = t => Object.fromEntries(examples.map((name, i) => [name, t.exampleAlts[i]]));
for (const p of guidePages(DIST, SITE, { es: altText(T.es), en: altText(T.en) })) write(p.alt[p.lang], textPage(p));
writeSitemap(DIST, SITE);
writeFileSync(`${DIST}/robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`✔ Portada en español e inglés, sitemap, robots.txt, ejemplos (${realPhotos ? 'fotos reales' : 'ilustraciones'}) y modelos de encuadre (${models})`);
