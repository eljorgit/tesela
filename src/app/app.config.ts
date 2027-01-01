import { ApplicationConfig, ErrorHandler, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { dictOf, LANG, onLangChange } from './core/i18n';
import { ReportingErrorHandler } from './core/report';
import { provideServiceWorker } from '@angular/service-worker';
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
import { providePrimeNG } from 'primeng/config';
import { PRIMEUI_LICENSE } from './license.generated';

/** Aura en blanco y negro: minimalista y solo en oscuro. */
const Noir = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{zinc.50}',
      100: '{zinc.100}',
      200: '{zinc.200}',
      300: '{zinc.300}',
      400: '{zinc.400}',
      500: '{zinc.500}',
      600: '{zinc.600}',
      700: '{zinc.700}',
      800: '{zinc.800}',
      900: '{zinc.900}',
      950: '{zinc.950}',
    },
    colorScheme: {
      dark: {
        primary: {
          color: '{zinc.50}',
          contrastColor: '{zinc.950}',
          hoverColor: '{zinc.200}',
          activeColor: '{zinc.300}',
        },
        highlight: {
          background: 'rgba(250, 250, 250, .16)',
          focusBackground: 'rgba(250, 250, 250, .24)',
          color: 'rgba(255,255,255,.87)',
          focusColor: 'rgba(255,255,255,.87)',
        },
        surface: {
          0: '#ffffff',
          50: '{zinc.50}',
          100: '{zinc.100}',
          200: '{zinc.200}',
          300: '{zinc.300}',
          400: '{zinc.400}',
          500: '{zinc.500}',
          600: '{zinc.600}',
          700: '{zinc.700}',
          800: '#1d1d21',
          900: '#141417',
          950: '#0b0b0d',
        },
      },
    },
  },
});

/**
 * @param runtimeLicense clave leída de env.json junto al index.html (opcional);
 * si está vacía se usa la de .env compilada.
 */
export const appConfig = (runtimeLicense = ''): ApplicationConfig => ({
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Textos: public/i18n/es.json y en.json (ver core/i18n.ts). El diccionario del idioma de la
    // página ya está cargado al arrancar; el otro se carga al cambiar de idioma.
    provideTranslateService({ lang: LANG, fallbackLang: 'es' }),
    provideAppInitializer(() => {
      const tr = inject(TranslateService);
      tr.setTranslation(LANG, dictOf(LANG)!);
      tr.use(LANG);
      onLangChange((l, d) => {
        tr.setTranslation(l, d);
        tr.use(l);
      });
    }),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    // Instalable como app y funciona sin conexión.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:20000',
    }),
    providePrimeNG({
      ripple: false,
      // Primero env.json (editable sin recompilar), luego .env (compilado).
      license: runtimeLicense || PRIMEUI_LICENSE || undefined,
      theme: {
        preset: Noir,
        options: { darkModeSelector: '.app-dark' },
      },
    }),
  ],
});
