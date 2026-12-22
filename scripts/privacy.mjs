// Página de privacidad y condiciones, en español (/privacidad/) e inglés (/en/privacy/).
// Direcciones limpias (sin .html); /privacidad.html redirige a la nueva.
import { mkdirSync, writeFileSync } from 'node:fs';

const SITE = 'https://tesela.malvioapps.com';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const T = {
  es: {
    lang: 'es',
    path: 'privacidad/',
    root: '../',
    title: 'Privacidad y condiciones',
    desc: 'Cómo trata tesela tus fotos y vídeos (no salen de tu dispositivo) y las condiciones de uso.',
    updated: 'Última actualización: 20 de diciembre de 2026',
    back: '← Volver a tesela',
    sections: [
      [
        'privacidad',
        'Privacidad',
        `<p><b>Tus fotos y vídeos no salen de tu dispositivo.</b> tesela funciona entera en tu navegador: los archivos se abren, se editan y se exportan en tu propio móvil u ordenador. No hay cuentas, ni servidor que reciba tus archivos, ni copias en la nube.</p>
<ul>
<li><b>Funciones inteligentes en tu dispositivo.</b> El encuadre automático, quitar el fondo y buscar fotos repetidas usan modelos de inteligencia artificial que se descargan de esta misma web y se ejecutan en tu navegador. Tus fotos no se envían a ningún sitio para analizarlas.</li>
<li><b>Guardado en tu navegador.</b> Para que no pierdas el trabajo al recargar, tus proyectos (archivos y ajustes) se guardan en el almacenamiento local de tu navegador (IndexedDB y localStorage). Solo están en ese dispositivo y se borran al eliminarlos desde «Recientes» o al borrar los datos del sitio.</li>
<li><b>Pasar fotos entre dispositivos.</b> Al usar el QR, los dos dispositivos se conectan directamente entre sí (WebRTC, cifrado de extremo a extremo). Para encontrarse usan el servidor público de PeerJS, que solo ve los datos de conexión, no tus archivos. Si una red no permite la conexión directa, los datos cifrados pueden pasar por un servidor de retransmisión, que no puede leerlos.</li>
<li><b>Plantillas compartidas.</b> El enlace o QR de una plantilla lleva dentro solo el diseño (huecos, colores, formas), nunca tus fotos.</li>
<li><b>Sin cookies ni seguimiento.</b> tesela no usa cookies ni publicidad, y no crea perfiles de nadie.</li>
<li><b>Estadísticas anónimas.</b> Para saber si tesela se usa y qué funciones sirven, contamos visitas y acciones (por ejemplo «exportar» o «quitar el fondo») con <a href="https://www.goatcounter.com" rel="noopener">GoatCounter</a>, sin cookies ni identificadores: solo se suma uno al contador, junto con datos generales como el país, el navegador o el tamaño de pantalla. Nunca se envía nada de tus fotos, vídeos ni textos. Si lo bloqueas, tesela funciona igual.</li>
<li><b>Alojamiento.</b> La web se sirve desde GitHub Pages, con el dominio gestionado en Cloudflare. Como cualquier servidor web, pueden registrar datos técnicos de la visita (como la dirección IP) según sus propias políticas de privacidad.</li>
</ul>`,
      ],
      [
        'condiciones',
        'Condiciones de uso',
        `<ul>
<li>tesela es gratuita y se ofrece «tal cual», sin garantías. Guarda copia de tus originales.</li>
<li>Eres responsable del contenido que editas y publicas, y de tener los derechos sobre las fotos, vídeos y sonidos que uses.</li>
<li>tesela no está afiliada a Instagram, TikTok, WhatsApp ni Meta. Sus nombres son marcas de sus dueños; la interfaz de Instagram solo se imita como guía visual dentro del editor y no se exporta.</li>
<li>Las pegatinas, marcos y diseños incluidos son propios de tesela y puedes usarlos en lo que publiques.</li>
<li>El código es abierto y está en <a href="https://github.com/eljorgit/tesela" rel="noopener">GitHub</a>.</li>
</ul>`,
      ],
      [
        'contacto',
        'Contacto',
        `<p>tesela está hecha por Jorge, de <a href="https://malvioapps.com" rel="noopener">MalvioApps</a>. Para cualquier duda o petición, escribe a través de la web de MalvioApps.</p>`,
      ],
    ],
  },
  en: {
    lang: 'en',
    path: 'en/privacy/',
    root: '../../en/',
    title: 'Privacy and terms',
    desc: 'How tesela handles your photos and videos (they never leave your device) and the terms of use.',
    updated: 'Last updated: December 20, 2026',
    back: '← Back to tesela',
    sections: [
      [
        'privacy',
        'Privacy',
        `<p><b>Your photos and videos never leave your device.</b> tesela runs entirely in your browser: files are opened, edited and exported on your own phone or computer. There are no accounts, no server that receives your files and no cloud copies.</p>
<ul>
<li><b>Smart features on your device.</b> Auto-framing, background removal and duplicate detection use AI models that are downloaded from this same website and run in your browser. Your photos are never sent anywhere to be analyzed.</li>
<li><b>Saved in your browser.</b> So you don’t lose your work when reloading, your projects (files and settings) are stored in your browser’s local storage (IndexedDB and localStorage). They only exist on that device and are deleted when you remove them from “Recent” or clear the site’s data.</li>
<li><b>Sending photos between devices.</b> When you use the QR code, both devices connect directly to each other (WebRTC, end-to-end encrypted). To find each other they use the public PeerJS server, which only sees connection data, not your files. If a network doesn’t allow a direct connection, the encrypted data may go through a relay server, which cannot read it.</li>
<li><b>Shared templates.</b> A template link or QR only contains the layout (slots, colors, shapes), never your photos.</li>
<li><b>No cookies or tracking.</b> tesela uses no cookies or ads, and builds no profile of anyone.</li>
<li><b>Anonymous statistics.</b> To know whether tesela is used and which features help, we count visits and actions (such as “export” or “remove background”) with <a href="https://www.goatcounter.com" rel="noopener">GoatCounter</a>, without cookies or identifiers: it only adds one to a counter, along with general data such as country, browser or screen size. Nothing from your photos, videos or text is ever sent. If you block it, tesela works just the same.</li>
<li><b>Hosting.</b> The website is served from GitHub Pages, with the domain managed by Cloudflare. Like any web server, they may log technical visit data (such as your IP address) under their own privacy policies.</li>
</ul>`,
      ],
      [
        'terms',
        'Terms of use',
        `<ul>
<li>tesela is free and provided “as is”, without warranties. Keep copies of your originals.</li>
<li>You are responsible for the content you edit and publish, and for having the rights to the photos, videos and sounds you use.</li>
<li>tesela is not affiliated with Instagram, TikTok, WhatsApp or Meta. Their names are trademarks of their owners; Instagram’s interface is only imitated as a visual guide inside the editor and is never exported.</li>
<li>The included stickers, frames and layouts are tesela’s own and you can use them in what you publish.</li>
<li>The code is open source and available on <a href="https://github.com/eljorgit/tesela" rel="noopener">GitHub</a>.</li>
</ul>`,
      ],
      [
        'contact',
        'Contact',
        `<p>tesela is made by Jorge from <a href="https://malvioapps.com" rel="noopener">MalvioApps</a>. For any question or request, get in touch through the MalvioApps website.</p>`,
      ],
    ],
  },
};

const CSS = `:root{color-scheme:dark;--bg:#09090b;--text:#fafafa;--muted:#a1a1aa;--line:#27272a}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.65 Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}main{max-width:680px;margin:0 auto;padding:32px 22px 64px}a{color:var(--text)}.bar{display:flex;align-items:center;justify-content:space-between;gap:12px}.top{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:600;font-size:20px;letter-spacing:-.03em}.top img{width:28px;height:28px}.langs{display:flex;gap:6px}.langs a{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--line);border-radius:999px;text-decoration:none;font-size:13px;color:var(--muted)}.langs a.on{background:var(--text);color:var(--bg);border-color:var(--text)}a:focus-visible{outline:2px solid #60a5fa;outline-offset:3px}h1{font-size:28px;letter-spacing:-.03em;margin:32px 0 4px}h2{font-size:18px;margin:36px 0 8px;padding-top:20px;border-top:1px solid var(--line)}p,li{color:#d4d4d8}.muted{color:var(--muted);font-size:13px}footer{margin-top:48px;color:var(--muted);font-size:13px}`;

const FLAG_ES =
  '<svg viewBox="0 0 30 20" width="18" height="12" aria-hidden="true"><rect width="30" height="20" fill="#c60b1e"/><rect y="5" width="30" height="10" fill="#ffc400"/></svg>';
const FLAG_EN =
  '<svg viewBox="0 0 60 30" width="18" height="12" aria-hidden="true"><clipPath id="tf"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath><path d="M0,0 v30 h60 v-30 z" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#tf)" stroke="#C8102E" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></svg>';

function page(t) {
  const depth = t.path.split('/').filter(Boolean).length;
  const up = '../'.repeat(depth);
  const other = t.lang === 'es' ? T.en : T.es;
  // Al cambiar de idioma aquí, se recuerda para la app.
  const remember = (l) => `onclick="try{localStorage.setItem('tesela.lang','${l}')}catch(e){}"`;
  return `<!doctype html>
<html lang="${t.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.title)} · tesela</title>
<meta name="description" content="${esc(t.desc)}">
<link rel="canonical" href="${SITE}/${t.path}">
<link rel="alternate" hreflang="es" href="${SITE}/${T.es.path}">
<link rel="alternate" hreflang="en" href="${SITE}/${T.en.path}">
<link rel="alternate" hreflang="x-default" href="${SITE}/${T.es.path}">
<link rel="icon" type="image/svg+xml" href="${up}favicon.svg">
<meta name="theme-color" content="#09090b">
<style>${CSS}</style>
  <!-- Visitas anónimas, sin cookies (GoatCounter): ver /privacidad/ -->
  <script data-goatcounter="https://tesela.stats.malvioapps.com/count" async src="/gc/count.js"></script>
</head>
<body>
<main>
<div class="bar">
<a class="top" href="${t.root}"><img src="${up}favicon.svg" alt=""> tesela</a>
<nav class="langs" aria-label="${t.lang === 'es' ? 'Idioma' : 'Language'}">
<a href="${up}${T.es.path}" class="${t.lang === 'es' ? 'on' : ''}" ${t.lang === 'es' ? 'aria-current="page"' : ''} lang="es" aria-label="ES · Español" ${remember('es')}>${FLAG_ES} ES</a>
<a href="${up}${T.en.path}" class="${t.lang === 'en' ? 'on' : ''}" ${t.lang === 'en' ? 'aria-current="page"' : ''} lang="en" aria-label="EN · English" ${remember('en')}>${FLAG_EN} EN</a>
</nav>
</div>
<h1>${esc(t.title)}</h1>
<p class="muted">${esc(t.updated)}</p>
${t.sections.map(([id, h, body]) => `<h2 id="${id}">${esc(h)}</h2>\n${body}`).join('\n')}
<footer><a href="${t.root}">${esc(t.back)}</a> · <a href="${up}${other.path}" lang="${other.lang}" ${remember(other.lang)}>${esc(other.title)}</a></footer>
</main>
</body>
</html>
`;
}

export function buildPrivacy(dist) {
  for (const t of [T.es, T.en]) {
    mkdirSync(`${dist}/${t.path}`, { recursive: true });
    writeFileSync(`${dist}/${t.path}index.html`, page(t));
  }
  // La dirección antigua lleva a la nueva.
  writeFileSync(
    `${dist}/privacidad.html`,
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>tesela</title>` +
      `<link rel="canonical" href="${SITE}/${T.es.path}"><meta http-equiv="refresh" content="0; url=privacidad/">` +
      `<script>location.replace('privacidad/' + location.hash)</script></head><body><a href="privacidad/">Privacidad</a></body></html>`,
  );
  return { es: T.es.path, en: T.en.path };
}
