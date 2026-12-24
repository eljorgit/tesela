// Contenido de las guías y sitemap. El molde (cabecera, barra y pie) es el de toda la web: scripts/landing.mjs.
import { existsSync, writeFileSync } from 'node:fs';
import { guides } from './guides.mjs';

const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const home = (lang) => (lang === 'es' ? '/' : '/en/');
const path = (guide, lang) => home(lang) + guide[lang].slug + '/';
const pair = (g) => ({ es: path(g, 'es'), en: path(g, 'en'), updated: g.updated });

export function guideLinks(lang, omit) {
  return guides
    .filter((g) => g !== omit)
    .map(
      (g) =>
        `<a href="${path(g, lang)}" data-spa data-es="${path(g, 'es')}" data-en="${path(g, 'en')}">${esc(g[lang].title)}</a>`,
    )
    .join('\n');
}

const CTA = {
  story: ['Crear una historia', 'Make a story'],
  post: ['Crear un post', 'Make a post'],
  carousel: ['Crear un carrusel', 'Make a carousel'],
};

/** Captura de un paso, en móvil y en ordenador (scripts/guide-shots.mjs). El selector o el dispositivo deciden cuál se ve. */
const DEVICES = [
  ['mobile', 780, 720],
  ['desktop', 1600, 1000],
];
const shot = (g, lang, i) => {
  const t = g[lang];
  const label = lang === 'en' ? 'tesela screenshot' : 'Captura de tesela';
  const images = DEVICES.map(
    ([d, w, h]) =>
      `<img class="g-${d}" src="/guides/${g.image}-${i + 1}-${lang}-${d}.webp" alt="${esc(`${label}: ${t.steps[i]}`)}" width="${w}" height="${h}" loading="lazy" decoding="async">`,
  );
  return `<figure>${images.join('')}<figcaption>${esc(t.shots[i])}</figcaption></figure>`;
};
const picker = (en) => `<fieldset class="g-pick">
        <legend>${en ? 'Screenshots on' : 'Capturas en'}</legend>
        <label><input type="radio" name="guide-ui" value="mobile"><span><i class="bi bi-phone"></i> ${en ? 'Phone' : 'Móvil'}</span></label>
        <label><input type="radio" name="guide-ui" value="desktop"><span><i class="bi bi-laptop"></i> ${en ? 'Computer' : 'Ordenador'}</span></label>
      </fieldset>`;

function guide(g, lang, site, dist, alt) {
  const t = g[lang];
  const en = lang === 'en';
  const image = existsSync(`${dist}/docs/ejemplo-${g.image}.webp`) ? g.image : 'formas';
  const src = `/docs/ejemplo-${image}`;
  const [w, h] = image === 'carrusel' ? [1296, 540] : [540, 960];
  // Abre la portada con el formato de la guía ya elegido.
  const button = `<a class="l-btn" data-spa data-track="guide-${g.format}" href="${home(lang)}#crear-${g.format}">${CTA[g.format][Number(en)]}</a>`;
  const steps = [t.a, t.b, t.c];
  return {
    lang,
    alt: { es: path(g, 'es'), en: path(g, 'en') },
    title: `${t.title} | Tesela`,
    description: t.description,
    type: 'article',
    image: `${src}.jpg`,
    imageAlt: alt[lang][image],
    jsonld: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: t.title,
      description: t.description,
      inLanguage: lang,
      mainEntityOfPage: site + path(g, lang),
      image: `${site}${src}.jpg`,
      dateModified: g.updated,
      author: { '@type': 'Organization', name: 'MalvioApps', url: 'https://malvioapps.com/' },
    },
    html: `
  <article>
    <div class="p-hero">
      <div class="p-copy">
        <span class="p-tag"><i class="bi bi-journal-text"></i> ${en ? 'Practical guide' : 'Guía práctica'}</span>
        <h1 tabindex="-1">${esc(t.title)}</h1>
        <p>${esc(t.description)}</p>
        ${button}
      </div>
      <figure class="p-art"><picture><source type="image/webp" srcset="${src}.webp"><img src="${src}.jpg" alt="${esc(alt[lang][image])}" width="${w}" height="${h}" decoding="async"></picture></figure>
    </div>
    <section class="l-sec g-ui">
      <h2>${en ? 'Step by step' : 'Paso a paso'}</h2>
      ${picker(en)}
      <ol class="g-steps">
        ${steps.map((s, i) => `<li><div><h3>${esc(t.steps[i])}</h3><p>${esc(s)}</p></div>${shot(g, lang, i)}</li>`).join('\n        ')}
      </ol>
    </section>
    <section class="l-sec">
      <h2>${esc(t.heading)}</h2>
      <p class="p-lead">${esc(t.example)}</p>
    </section>
    <section class="l-sec">
      <h2>${en ? 'Common questions' : 'Dudas habituales'}</h2>
      <div class="l-faq">
        ${[[t.question, t.answer], ...t.more].map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n        ')}
      </div>
    </section>
    <p class="l-cta">${button}</p>
  </article>
  <section class="l-sec" style="margin-top:44px">
    <h2>${en ? 'More guides' : 'Más guías'}</h2>
    <nav class="l-guides">${guideLinks(lang, g)}</nav>
  </section>`,
  };
}

export const guidePages = (dist, site, alt) => guides.flatMap((g) => ['es', 'en'].map((lang) => guide(g, lang, site, dist, alt)));

export function writeSitemap(dist, site) {
  // Fechas editoriales, independientes de la fecha de compilación.
  const pages = [
    { es: '/', en: '/en/', updated: '2026-12-24' },
    { es: '/privacidad/', en: '/en/privacy/', updated: '2026-12-20' },
    ...guides.map(pair),
  ];
  const rows = pages.flatMap((p) =>
    ['es', 'en'].map((l) => {
      const alts = ['es', 'en']
        .map((k) => `<xhtml:link rel="alternate" hreflang="${k}" href="${site + p[k]}"/>`)
        .join('');
      return `<url><loc>${site + p[l]}</loc><lastmod>${p.updated}</lastmod>${alts}</url>`;
    }),
  );
  writeFileSync(
    dist + '/sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${rows.join('\n')}
</urlset>\n`,
  );
}
