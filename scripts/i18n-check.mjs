// Comprueba los textos (public/i18n/*.json) antes de compilar:
//  - los dos idiomas tienen las mismas claves, ninguna vacía y los mismos huecos ({{p1}}…);
//  - toda clave que usa el código existe;
//  - avisa de las claves que no usa nadie.
// Falla (y para la compilación) si algo de lo primero no se cumple.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LANGS = ['es', 'en'];
const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(`public/i18n/${l}.json`, 'utf8'))]));
const flat = (o, p = '', out = new Map()) => {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k;
    if (v && typeof v === 'object') flat(v, key, out);
    else out.set(key, v);
  }
  return out;
};
const maps = Object.fromEntries(LANGS.map((l) => [l, flat(dict[l])]));
const errors = [];
const holes = (s) => [...String(s).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(',');

for (const a of LANGS)
  for (const b of LANGS) {
    if (a === b) continue;
    for (const k of maps[a].keys()) if (!maps[b].has(k)) errors.push(`${b}.json no tiene ${k}`);
  }
for (const l of LANGS)
  for (const [k, v] of maps[l]) {
    if (typeof v !== 'string' || !v.trim()) errors.push(`${l}.json: ${k} está vacía`);
    if (l !== 'es' && maps.es.has(k) && holes(v) !== holes(maps.es.get(k))) errors.push(`${l}.json: ${k} no tiene los mismos huecos que en español`);
  }

// Claves usadas en el código: 'SECCION.CLAVE' entre comillas.
const used = new Set();
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|html)$/.test(f) && !f.endsWith('.spec.ts'))
      for (const m of readFileSync(p, 'utf8').matchAll(/'([A-Z][A-Z0-9_]*\.[A-Z0-9][A-Z0-9_]*)'/g)) {
        used.add(m[1]);
        if (!maps.es.has(m[1])) errors.push(`${p}: usa ${m[1]}, que no existe`);
      }
  }
};
walk('src/app');
// Secciones que se leen sin la clave escrita en el código (por la etiqueta del modelo o el texto del dibujo).
const DYNAMIC = ['OBJECTS.', 'DRAWINGS.'];
const unused = [...maps.es.keys()].filter((k) => !used.has(k) && !DYNAMIC.some((p) => k.startsWith(p)));
if (unused.length) console.warn(`i18n: ${unused.length} claves sin usar:\n  ${unused.join('\n  ')}`);
if (errors.length) {
  console.error(`✖ i18n:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`✔ i18n: ${maps.es.size} textos en ${LANGS.join(' y ')}`);
