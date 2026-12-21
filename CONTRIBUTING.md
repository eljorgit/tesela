# Contributing to tesela

Thanks for wanting to help! Bug reports, ideas and pull requests are all welcome.
*(Más abajo, en español.)*

## Reporting a bug

Open an [issue](https://github.com/eljorgit/tesela/issues/new?labels=bug). If something fails inside the app, the error message has an **Report** button that opens the issue already filled in with your version and browser — just add what you were doing.

Please include:

- what you did, what you expected and what happened;
- your device and browser (and whether you use the installed app);
- a screenshot or screen recording if you can.

Never attach photos you don't want to be public.

## Running it locally

Requirements: Node.js 22+ and npm.

```bash
git clone https://github.com/eljorgit/tesela.git
cd tesela
npm install
cp .env.example .env   # optional: add your PRIMEUI_LICENSE key
npm start              # http://localhost:4200
```

Without a PrimeUI key everything works; PrimeNG just shows its license notice.
To try it on your phone over your network, `npm run start:lan` (HTTPS is needed for the camera, sharing and the service worker).

Production build: `npm run build` (output in `dist/tesela/browser`). It also downloads the on-device models and the example photos, and generates the landing pages.

## Pull requests

1. Open an issue first for anything bigger than a small fix, so we can agree on the approach.
2. Keep the project's principles:
   - **Everything stays on the device.** No server, no account, no uploads, no cookies. Only anonymous counts via GoatCounter (`src/app/core/stats.ts`), never user content.
   - **Dark theme only**, PrimeNG components and Bootstrap Icons.
   - **Two languages.** UI strings are written in Spanish in the templates; add the English version to `src/app/core/i18n-en.ts` (Spanish text is the key, `{}` is a wildcard).
3. Run `npx tsc -p tsconfig.app.json --noEmit` and `npm run build` before sending.
4. Don't commit `.env`, `src/app/license.generated.ts`, `dist/` or your own photos.

By contributing you agree that your contribution is licensed under the MIT license of this project.

---

# Cómo colaborar

¡Gracias por querer ayudar! Se aceptan avisos de fallos, ideas y pull requests.

- **Fallos:** abre una [incidencia](https://github.com/eljorgit/tesela/issues/new?labels=bug). Si algo falla dentro de la app, el aviso de error tiene un botón **Avisar** que la abre ya rellenada con tu versión y navegador. Cuenta qué estabas haciendo y, si puedes, añade una captura. No adjuntes fotos que no quieras hacer públicas.
- **En local:** `npm install`, copia `.env.example` a `.env` (la clave de PrimeUI es opcional) y `npm start`.
- **Pull requests:** para cambios grandes, abre antes una incidencia. Todo debe seguir funcionando en el dispositivo (sin servidor ni cuentas), solo en oscuro, y con los textos en español en las plantillas y su traducción en `src/app/core/i18n-en.ts`.
- Al colaborar aceptas que tu aportación se publique con la licencia MIT del proyecto.
