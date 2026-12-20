/**
 * Instalar tesela como app (PWA). Chrome/Edge/Samsung avisan con `beforeinstallprompt`, que
 * hay que guardar para lanzar la instalación desde un botón propio. En iPhone/iPad no existe:
 * se explica el paso de «Compartir → Añadir a pantalla de inicio».
 */
import { signal } from '@angular/core';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
/** Hay instalación nativa disponible (botón «Instalar»). */
export const canPrompt = signal(false);
export const installed = signal(isStandalone());
/** Ventana con los pasos para iPhone/iPad (la abre el aviso o el botón de la barra). */
export const iosHelpOpen = signal(false);

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** iPhone o iPad (también el iPad que se presenta como Mac) en Safari. */
export const IS_IOS =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));

/** Se llama antes de arrancar la app, para no perder el aviso del navegador. */
export function listenForInstall() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    canPrompt.set(true);
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    canPrompt.set(false);
    installed.set(true);
  });
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  await deferred.prompt();
  const { outcome } = await deferred.userChoice;
  deferred = null;
  canPrompt.set(false);
  if (outcome === 'accepted') installed.set(true);
  return outcome === 'accepted';
}

const KEY = 'tesela.installDismissed';
const DAYS = 30;

export function dismissedRecently(): boolean {
  try {
    const t = Number(localStorage.getItem(KEY) || 0);
    return Date.now() - t < DAYS * 86400000;
  } catch {
    return false;
  }
}

export function dismissInstall() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* sin almacenamiento */
  }
}
