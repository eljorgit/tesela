import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { startTranslation } from './app/core/i18n';

startTranslation();

/** env.json (junto a index.html) permite poner la clave sin recompilar. */
async function runtimeLicense(): Promise<string> {
  try {
    const r = await fetch('env.json', { cache: 'no-store' });
    if (!r.ok) return '';
    const j = await r.json();
    return typeof j?.PRIMEUI_LICENSE === 'string' ? j.PRIMEUI_LICENSE.trim() : '';
  } catch {
    return '';
  }
}

runtimeLicense()
  .then((key) => bootstrapApplication(App, appConfig(key)))
  .catch((err) => console.error(err));
