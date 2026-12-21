/**
 * «Avisar de un fallo»: abre una incidencia nueva en GitHub ya rellenada con la versión,
 * el navegador y el error. No se envía nada solo: la persona lo ve y decide si la publica.
 */
import { APP_BUILD, APP_VERSION } from '../license.generated';
import { ErrorHandler } from '@angular/core';
import { lang } from './i18n';

export const REPO = 'https://github.com/eljorgit/tesela';

/** Texto del error sin datos personales: mensaje y las primeras líneas de la pila, sin rutas de archivos del usuario. */
function describe(err: unknown): string {
  const e = err as { name?: string; message?: string; stack?: string } | null;
  const msg = e?.message ?? String(err ?? '');
  const stack = (e?.stack ?? '')
    .split('\n')
    .slice(0, 6)
    .join('\n')
    .replace(/blob:[^\s)]+/g, 'blob:…');
  return [e?.name && e.name !== 'Error' ? `${e.name}: ${msg}` : msg, stack].filter(Boolean).join('\n').slice(0, 1500);
}

export function issueUrl(err?: unknown): string {
  const es = lang() !== 'en';
  const lines = [
    es ? '**¿Qué estabas haciendo?**' : '**What were you doing?**',
    '',
    '',
    es ? '**¿Qué esperabas y qué pasó?**' : '**What did you expect, and what happened?**',
    '',
    '',
    '---',
    `- tesela ${APP_VERSION} (${APP_BUILD})`,
    `- ${navigator.userAgent}`,
    `- ${screen.width}×${screen.height} @${devicePixelRatio}x · ${matchMedia('(display-mode: standalone)').matches ? 'app' : 'web'} · ${lang()}`,
  ];
  if (err !== undefined) lines.push('', '```', describe(err), '```');
  const title = err !== undefined ? `Error: ${(err as Error)?.message ?? String(err)}`.slice(0, 90) : '';
  return `${REPO}/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(lines.join('\n'))}`;
}

/** Errores que no son fallos de tesela (extensiones, cancelaciones, avisos del navegador). */
function ignorable(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  const m = e?.message ?? String(err ?? '');
  return (
    e?.name === 'AbortError' ||
    e?.name === 'NotAllowedError' ||
    /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|Load failed|Failed to fetch|NetworkError|dynamically imported module/i.test(m)
  );
}

const hook: { on: (err: unknown) => void } = { on: () => {} };

/** Los errores de Angular (plantillas, eventos) no llegan a window: pasan por aquí. */
export class ReportingErrorHandler extends ErrorHandler {
  override handleError(error: unknown): void {
    super.handleError(error);
    hook.on(error);
  }
}

/** Si algo falla sin control, ofrece avisar (como mucho una vez por minuto). */
export function watchErrors(notify: (text: string, action: { label: string; icon: string; run: () => void }) => void) {
  let last = 0;
  const on = (err: unknown) => {
    if (ignorable(err) || Date.now() - last < 60_000) return;
    last = Date.now();
    notify('Algo ha fallado. Si se repite, avísanos y lo arreglamos.', {
      label: 'Avisar',
      icon: 'bi bi-github',
      run: () => window.open(issueUrl(err), '_blank', 'noopener'),
    });
  };
  hook.on = on;
  addEventListener('error', (e) => on(e.error ?? e.message));
  addEventListener('unhandledrejection', (e) => on(e.reason));
}
