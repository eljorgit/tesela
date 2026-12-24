import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
        `<a href="${path(g, lang)}" data-es="${path(g, 'es')}" data-en="${path(g, 'en')}">${esc(g[lang].title)}</a>`,
    )
    .join('\n');
}

const css = `
*{box-sizing:border-box}body{margin:0;background:#0b0b0d;color:#fafafa;font:1.08rem/1.6 system-ui,sans-serif}
header,main,footer{max-width:1040px;margin:auto;padding:0 clamp(20px,5vw,56px)}
header,.hero,nav{display:flex;align-items:center;justify-content:space-between;gap:24px}
header{height:78px}a{color:inherit;text-underline-offset:5px}a:hover{color:#a8e7d2}
.logo{font-size:1.55rem;font-weight:800;text-decoration:none;letter-spacing:-.06em}
.hero{padding:44px 0;border-block:1px solid #303036}.copy{flex:1}h1{font-size:clamp(2rem,5vw,3.5rem);line-height:1.06;letter-spacing:-.045em;margin:12px 0 20px;text-wrap:balance}
h2{font-size:1.55rem;line-height:1.25;letter-spacing:-.025em;margin:30px 0 10px}
p,li{color:#cdccd3}small{color:#a8e7d2;letter-spacing:.12em;font-weight:700}
img{display:block;max-width:100%;max-height:400px;border-radius:18px;margin:auto}
figure{width:36%;margin:0}.wide{width:46%}.cta{display:inline-block;padding:12px 20px;border-radius:12px;color:#101012;background:#fafafa;font-weight:650;text-decoration:none;margin:8px 0}.cta:hover{color:#101012;background:#a8e7d2}
article{max-width:680px;margin:48px auto}ol{padding:0;list-style:none;counter-reset:item}li{counter-increment:item;position:relative;padding:16px 0 16px 50px;border-top:1px solid #303036}
li:before{content:counter(item);position:absolute;left:0;text-align:center;background:#27272c;color:#fff;width:32px;line-height:32px;border-radius:50%}
footer{padding-bottom:64px}nav{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}nav a{border-top:1px solid #303036;padding:16px 0}
@media(max-width:700px){.hero{display:block;padding:24px 0}figure,.wide{width:100%;margin-top:24px}img{max-height:300px}nav{display:block}nav a{display:block}}
`;

function render(g, lang, site, dist, alt) {
  const t = g[lang],
    en = lang === 'en',
    other = en ? 'es' : 'en';
  const url = site + path(g, lang);
  const image = existsSync(dist + '/docs/ejemplo-' + g.image + '.webp') ? g.image : 'formas';
  const src = '/docs/ejemplo-' + image + '.webp';
  const cta = {
    story: ['Crear una historia', 'Make a story'],
    post: ['Crear un post', 'Make a post'],
    carousel: ['Crear un carrusel', 'Make a carousel'],
  }[g.format][Number(en)];
  const button = `<a class="cta" href="${home(lang)}#crear-${g.format}">${cta} →</a>`;
  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: t.title,
    description: t.description,
    inLanguage: lang,
    mainEntityOfPage: url,
    image: site + src,
    dateModified: g.updated,
    author: { '@type': 'Organization', name: 'MalvioApps', url: 'https://malvioapps.com/' },
  };
  return `<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)} | Tesela</title>
<meta name="description" content="${esc(t.description)}">
<link rel="icon" href="/favicon.svg"><link rel="canonical" href="${url}">
${['es', 'en', 'x-default'].map((l) => `<link rel="alternate" hreflang="${l}" href="${site + path(g, l === 'en' ? 'en' : 'es')}">`).join('\n')}
<meta property="og:type" content="article"><meta property="og:title" content="${esc(t.title)}">
<meta property="og:description" content="${esc(t.description)}"><meta property="og:image" content="${site + src}"><meta property="og:url" content="${url}">
<script type="application/ld+json">${JSON.stringify(article).replaceAll('<', '\\u003c')}</script>
<style>${css}</style></head><body>
<header><a class="logo" href="${home(lang)}">tesela</a><a lang="${other}" hreflang="${other}" href="${path(g, other)}">${en ? 'Español' : 'English'}</a></header>
<main><section class="hero"><div class="copy"><small>${en ? 'PRACTICAL GUIDE' : 'GUÍA PRÁCTICA'}</small><h1>${esc(t.title)}</h1><p>${esc(t.description)}</p>${button}</div>
<figure class="${image === 'carrusel' ? 'wide' : ''}"><img src="${src}" alt="${esc(alt[lang][image])}"></figure></section>
<article><h2>${esc(t.heading)}</h2><p>${esc(t.example)}</p>
<h2>${en ? 'Step by step' : 'Paso a paso'}</h2><ol>${[t.a, t.b, t.c].map((s) => '<li>' + esc(s) + '</li>').join('')}</ol>
<h2>${esc(t.question)}</h2><p>${esc(t.answer)}</p>${button}</article></main>
<footer><h2>${en ? 'More guides' : 'Más guías'}</h2><nav>${guideLinks(lang, g)}</nav><p><a href="${en ? '/en/privacy/' : '/privacidad/'}">${en ? 'Privacy and terms' : 'Privacidad y condiciones'}</a> · <a href="https://malvioapps.com/">MalvioApps</a></p></footer></body></html>`;
}

export function publishGuides(dist, site, alt) {
  for (const g of guides)
    for (const lang of ['es', 'en']) {
      const dir = dist + path(g, lang);
      mkdirSync(dir, { recursive: true });
      writeFileSync(dir + 'index.html', render(g, lang, site, dist, alt));
    }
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
