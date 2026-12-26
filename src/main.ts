import { startA11yFixes, startDialogFocus, startFocusIntoView } from './app/core/a11y';
import { PRIMEUI_LICENSE } from './app/license.generated';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { LANG, loadLang } from './app/core/i18n';
import { startPages } from './app/core/pages';
import { listenForInstall } from './app/core/install';

startPages();
// Antes de arrancar: el aviso de instalación del navegador llega muy pronto.
listenForInstall();
startA11yFixes();
startDialogFocus();
startFocusIntoView();

/** env.json (junto a index.html) permite poner la clave sin recompilar. */
async function runtimeLicense(): Promise<string> {
  // Si la clave ya viene al compilar (como en la web publicada), no se pide: así no hay un 404 en cada visita.
  if (PRIMEUI_LICENSE) return '';
  try {
    const r = await fetch('env.json', { cache: 'no-store' });
    if (!r.ok) return '';
    const j = await r.json();
    return typeof j?.PRIMEUI_LICENSE === 'string' ? j.PRIMEUI_LICENSE.trim() : '';
  } catch {
    return '';
  }
}

// Antes de arrancar, el diccionario del idioma de la página (los textos salen ya traducidos).
// El español se carga siempre: con él se reconocen los textos de los dibujos (trDrawing).
Promise.all([runtimeLicense(), loadLang(LANG), loadLang('es')])
  .then(([key]) => bootstrapApplication(App, appConfig(key)))
  .catch((err) => console.error(err));
