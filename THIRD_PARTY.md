# Third-party software and assets / Software y recursos de terceros

tesela's own code is MIT-licensed (see `LICENSE`). These parts are not, and keep their own licenses.
El código propio de tesela es MIT. Estas piezas no lo son y conservan su licencia.

## Libraries / Librerías

| Package | License | Notes |
| --- | --- | --- |
| [Angular](https://angular.dev) | MIT | |
| [PrimeNG](https://primeng.org) / PrimeUI | [PrimeUI License](https://primeui.dev/licenses) | Commercial license with a free Community tier. A key goes in `.env` (`PRIMEUI_LICENSE`); without one the app still builds and runs, showing PrimeNG's license notice. |
| [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | On-device background removal, face and object detection, image embeddings. |
| [Mediabunny](https://mediabunny.dev) | MPL-2.0 | MP4 encoding and decoding. |
| [@mediabunny/aac-encoder](https://www.npmjs.com/package/@mediabunny/aac-encoder) | MPL-2.0 (bundles parts of FFmpeg under their own licenses, see the package's `licenses/` folder) | Only loaded when the browser has no AAC encoder. |
| [PeerJS](https://peerjs.com) | MIT | Phone ↔ computer transfers (WebRTC). |
| [Bootstrap Icons](https://icons.getbootstrap.com) | MIT | |

## Models / Modelos

Downloaded at build time by `scripts/models.mjs` from Google's MediaPipe model storage (Apache-2.0 model cards):
`selfie_segmenter`, `magic_touch`, `blaze_face_short_range`, `efficientdet_lite0`, `mobilenet_v3_small`.

## Images / Imágenes

- **Example photos** on the landing page and in `README.md`: [WordPress Photo Directory](https://wordpress.org/photos/), CC0. Downloaded at build time by `scripts/examples.mjs`.
- **Realistic frames** in `public/frames/` (cameras, photo booth, plane window, album, CRT TV): generated with Google Gemini for tesela, with no real brands, and cut out to leave the photo hole.

## GoatCounter count.js

`public/gc/count.js` is GoatCounter's counting script, copied unchanged from https://github.com/arp242/goatcounter (commit c031008) so it is served from tesela itself. ISC license, © Martin Tournoij.
