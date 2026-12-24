import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { guides } from './guides.mjs';

const dist = 'dist/tesela/browser';
const read = (file) => readFileSync(dist + file, 'utf8');
const site = (process.env.SITE_URL || 'https://tesela.malvioapps.com').replace(/\/$/, '');
const xml = read('/sitemap.xml');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const sw = JSON.parse(read('/ngsw.json'));
const excluded = sw.navigationUrls.filter((u) => !u.positive).map((u) => new RegExp(u.regex));
const titles = new Set();
assert.equal(new Set(urls).size, 4 + 2 * guides.length);
assert.equal(urls.length, new Set(urls).size);
assert.ok(read('/robots.txt').includes('Sitemap: ' + site + '/sitemap.xml'));
for (const url of urls) {
  const path = new URL(url).pathname;
  const html = read(path + 'index.html');
  assert.ok(html.includes('rel="canonical" href="' + url + '"'), url);
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, url);
  assert.match(html, /<meta name="description" content="[^"]+"/);
  assert.doesNotMatch(html, /noindex|location\.replace\(/i);
  titles.add(html.match(/<title>(.*?)<\/title>/)[1]);
  for (const lang of ['es', 'en']) {
    const alternate = html.match(new RegExp('hreflang="' + lang + '" href="([^"]+)"'))[1];
    assert.ok(urls.includes(alternate));
    assert.ok(read(new URL(alternate).pathname + 'index.html').includes('href="' + url + '"'));
  }
  for (const [, json] of html.matchAll(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
  ))
    JSON.parse(json);
  if (!html.includes('<article>')) continue;
  assert.ok(
    excluded.some((re) => re.test(path)),
    'Service worker intercepts ' + path,
  );
  const home = path.startsWith('/en/') ? '/en/' : '/';
  assert.ok(read(home + 'index.html').includes('href="' + path + '"'));
  assert.ok(html.includes('href="' + home + '#crear-'));
  for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g))
    assert.ok(urls.includes(site + href.split('#')[0]), href);
  assert.ok(readFileSync(dist + html.match(/<img src="([^"]+)"/)[1]).length > 0);
}
assert.equal(titles.size, urls.length);
console.log(
  'Verified',
  urls.length,
  'pages, alternate links, editor links, JSON-LD, sitemap and service worker.',
);
