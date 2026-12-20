// Lee .env y genera src/app/license.generated.ts antes de arrancar o compilar.
// Se ejecuta solo con `npm start` y `npm run build` (scripts prestart/prebuild).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const env = {};
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const key = (env.PRIMEUI_LICENSE ?? process.env.PRIMEUI_LICENSE ?? '').trim();
// Versión (package.json), fecha de compilación y commit (en GitHub Actions viene en GITHUB_SHA).
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const commit = (env.GITHUB_SHA ?? process.env.GITHUB_SHA ?? '').slice(0, 7);
const built = new Date().toISOString().slice(0, 10);
writeFileSync(
  'src/app/license.generated.ts',
  `// Generado por scripts/env.mjs a partir de .env. No editar.\n` +
    `export const PRIMEUI_LICENSE = ${JSON.stringify(key)};\n` +
    `export const APP_VERSION = ${JSON.stringify(pkg.version)};\n` +
    `export const APP_BUILD = ${JSON.stringify(commit ? `${built} · ${commit}` : built)};\n`,
);
console.log(key ? '✔ Licencia de PrimeUI cargada desde .env' : '⚠ PRIMEUI_LICENSE vacía en .env (PrimeNG mostrará el aviso de licencia)');
