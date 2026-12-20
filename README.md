# tesela

Collages de fotos y vídeos para historias de Instagram (9:16). Funciona solo en el navegador: no hay servidor ni API, y nada sale de tu dispositivo.

**Tecnología:** Angular 22 + TypeScript, PrimeNG 22, iconos Bootstrap Icons y [Mediabunny](https://mediabunny.dev) para decodificar y codificar vídeo con WebCodecs.

## Qué hace

- Admite de 1 a 10 fotos o vídeos, mezclados.
- Ofrece diseños predefinidos para cada cantidad: filas, columnas, cuadrículas y una celda grande arriba, abajo o a un lado. También puedes **girar** el diseño o **igualar** los tamaños.
- Con dos bloques tienes proporciones rápidas (25/75, 33/67, 40/60, 50/50…) y, en cualquier diseño, puedes **arrastrar las barras** para dar a cada celda el tamaño que quieras. Las barras se ajustan solas a 1/4, 1/3 y 1/2.
- **Gestos en cada celda:** un dedo mueve la imagen, dos dedos hacen zoom y la giran (se ajusta sola a 0°, 90°…). En el ordenador se usa la rueda para el zoom y Mayús + rueda para girar.
- **Al tocar una celda** se abren sus opciones: recortar el vídeo (inicio y fin), zoom, giro, girar 90°, encajar o rellenar, moverla de sitio, cambiar el archivo o quitarlo.
- **Fondo:** blanco, negro, un color o un desenfoque de cualquiera de los medios. También se ajustan la separación, el margen y las esquinas redondeadas.
- **Tiempo y sonido:**
  - La duración de la historia puede ser automática (la del vídeo más largo) o manual (1 a 60 s), y los vídeos cortos pueden repetirse en bucle.
  - Cada vídeo tiene su propio sonido, con volumen y **franjas** que indican cuándo suena. Por ejemplo: "solo de 5 s a 10 s", "solo este" o "todos a la vez" (se mezclan).
- **Exportación con la máxima calidad:**
  - En modo automático, la resolución sigue al archivo de mayor calidad: un vídeo 4K da 2160×3840, uno de 1080p da 1080×1920 y uno de 720p da 720×1280. También se puede elegir a mano.
  - El vídeo sale en MP4 H.264 con un bitrate muy alto (unos 50 Mbps en 4K), a 30 o 60 fps, con audio AAC a 256 kbps.
  - Si el collage solo tiene fotos, sale una imagen PNG sin pérdida o JPG al 100 %.
  - En el móvil hay un botón **Compartir** que manda el archivo directamente a Instagram.

## Ejecutarlo

### Opción A: la versión ya compilada (compilada sin clave, ver la sección de licencia)

La carpeta `dist/tesela/browser` ya está lista. Solo hace falta servirla:

```bash
cd dist/tesela/browser
python3 -m http.server 8080
# o bien: npx serve -l 8080
```

Después abre **http://localhost:8080** en el navegador **del mismo dispositivo**.

### Opción B: modo desarrollo

```bash
npm install
npm start            # http://localhost:4200
```

En el móvil con Linux (Termux, proot, etc.):

```bash
pkg install nodejs     # o apt install nodejs npm
npm install
npm start
```

Después abre `http://localhost:4200` en Chrome, en el propio móvil.

### Opción C: en el móvil (Linux en Android, Termux, etc.)

No hace falta instalar Angular, solo servir la carpeta ya compilada:

```bash
pkg install unzip python        # en Termux (con apt: apt install unzip python3)
unzip tesela.zip
cd tesela/dist/tesela/browser
python3 -m http.server 8080
```

Abre **http://localhost:8080** en Chrome en el propio móvil. Al ser `localhost`, la exportación funciona.

Para quitar el aviso de licencia sin recompilar, edita `env.json` en esa misma carpeta y recarga la página:

```bash
nano env.json        # {"PRIMEUI_LICENSE": "tu-clave"}
```

### Opción D: desde el PC al móvil con Tailscale

Tailscale crea una URL con HTTPS válido, que es lo que necesita la exportación de vídeo:

```powershell
npm install
npm run start:tailscale              # Angular en 127.0.0.1:4200
tailscale serve --bg 4200            # en otra terminal; muestra https://<tu-pc>.<tailnet>.ts.net
```

Después abre la URL `https://….ts.net` en el móvil, que tiene que tener Tailscale activo. Para pararlo: `tailscale serve --https=443 off`.

### Importante: HTTPS / localhost

WebCodecs, la API que exporta el vídeo, solo funciona en un **contexto seguro**: `localhost` o `https://`. Si arrancas el servidor en el PC y entras desde el móvil con la IP (`http://192.168.x.x`), la vista previa funcionará pero **la exportación no**. En ese caso tienes dos salidas:

```bash
npm run start:lan     # ng serve con HTTPS (certificado propio: acepta el aviso del navegador)
```

…o ejecútalo directamente en el móvil (opciones A o B).

## Compatibilidad

- **Chrome / Edge (Android, Windows, Mac):** todo funciona, con audio AAC.
- **Chrome en Linux de escritorio:** suele faltar el codificador AAC, así que el audio sale en Opus dentro del MP4. Funciona, pero para Instagram es mejor exportar desde Android o Windows.
- **Safari (iOS/macOS 17+):** debería funcionar. Las fotos HEIC no se abren fuera de Safari; conviértelas a JPG.
- Si el dispositivo no puede codificar 4K, se baja automáticamente a la siguiente resolución y se avisa.
- Instagram corta las historias de más de 60 s.

## Estructura

```
src/app/
  core/
    models.ts         tipos y constantes (1080×1920, máx. 10, 60 s)
    layout.ts         árbol de diseño, presets 1–10, geometría y separadores
    render.ts         pinta la escena en un canvas (lo usan la vista previa y la exportación)
    media-loader.ts   carga de fotos y vídeos, miniaturas, detección de audio
    exporter.ts       exportación PNG/JPG y MP4 (Mediabunny + mezcla con OfflineAudioContext)
    editor-store.ts   estado con signals, reproducción sincronizada y audio
  features/
    home/             pantalla inicial (elegir archivos)
    editor/
      stage/          canvas + capa de gestos y barras arrastrables
      panels/         Diseño, Fondo, Sonido y Ajustar (celda)
      export-dialog/  diálogo de exportación
```

## Licencia de PrimeNG (.env)

PrimeNG 22 necesita una clave de PrimeUI. Escríbela en el archivo `.env` de la raíz del proyecto:

```
PRIMEUI_LICENSE=tu-clave-aquí
```

Cuando ejecutas `npm start` o `npm run build`, el script `scripts/env.mjs` lee esa clave y genera `src/app/license.generated.ts`, que es lo que importa `app.config.ts`. Ni `.env` ni el archivo generado se suben a git. También puedes ponerla sin recompilar en `env.json`, junto a `index.html` (dentro de `dist/tesela/browser/`, o en `public/` si estás en desarrollo); esa tiene prioridad. Si las dos están vacías, la web funciona igual, pero PrimeNG muestra el aviso "Invalid PrimeUI License".

**Ojo:** la carpeta `dist/` incluida se compiló sin clave. Para que el aviso desaparezca también ahí, vuelve a compilar con `npm run build` después de poner la clave.

## Publicación (GitHub Pages)

Cada push a `main` compila y publica la web con `.github/workflows/deploy.yml`. Se sirve en **https://tesela.malvioapps.com** (dominio propio en `public/CNAME`).

- En *Settings → Pages*, la opción *Source* tiene que ser **GitHub Actions** y *Custom domain* `tesela.malvioapps.com`.
- En Cloudflare hay un registro `CNAME tesela → eljorgit.github.io`. Déjalo en "DNS only" (nube gris) hasta que GitHub emita el certificado; después ya puedes activar el proxy (nube naranja) con SSL **Full (strict)**.
- La clave de PrimeUI se toma del secreto `PRIMEUI_LICENSE` del repositorio. Ten en cuenta que en una web pública la clave queda visible dentro del JavaScript.
