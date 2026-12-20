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
writeFileSync(
  'src/app/license.generated.ts',
  `// Generado por scripts/env.mjs a partir de .env. No editar.\nexport const PRIMEUI_LICENSE = ${JSON.stringify(key)};\n`,
);
console.log(key ? '✔ Licencia de PrimeUI cargada desde .env' : '⚠ PRIMEUI_LICENSE vacía en .env (PrimeNG mostrará el aviso de licencia)');
