// Actualizar la fecha solo cuando cambie el contenido de la guía.
export const guides = [
  {
    image: 'cuadricula',
    format: 'post',
    updated: '2026-12-24',
    es: {
      slug: 'collage-fotos-online',
      title: 'Cómo hacer un collage de fotos online',
      description:
        'Combina cinco fotos de un viaje sin perder el punto de interés. Aprende a elegir la cuadrícula, encuadrar cada imagen y descargar el collage.',
      heading: 'La foto que cuenta la historia',
      example:
        'Prueba con una panorámica del destino, dos retratos y dos detalles. Reserva el hueco más ancho para el paisaje y utiliza los otros cuatro para las personas y los detalles.',
      a: 'Elige Post y selecciona cinco fotos. Si el collage va a ir en un álbum cuadrado, selecciona 1:1 antes de ajustar los recortes.',
      b: 'Busca una distribución con un hueco central ancho. Coloca ahí la foto horizontal y reparte los retratos en las esquinas opuestas.',
      c: 'Ajusta el zoom dentro de cada hueco. Si una cara toca el borde, reduce el zoom o prueba una celda vertical antes de exportar.',
      question: '¿Por qué se recorta una foto?',
      answer:
        'La proporción del hueco puede ser distinta a la de la imagen. Prueba a cambiar de diseño antes de recortar una parte importante.',
      steps: ['Elige las fotos', 'Busca la cuadrícula', 'Encuadra y exporta'],
      // Pie de cada captura (scripts/guide-shots.mjs); los números son los de sus marcas.
      shots: [
        'En la portada, elige Post (1) y pulsa Elegir fotos y vídeos (2).',
        'En Diseño, este reparto deja una franja ancha en el centro.',
        'Toca una foto y mueve Zoom para encuadrarla en su hueco.',
      ],
      more: [
        ['¿Cuántas fotos caben en un collage?', 'Hasta 10 en una historia y hasta 20 en un post. Con más de seis por imagen conviene usar detalles sencillos: cada hueco queda pequeño en el móvil.'],
        ['¿Puedo cambiar el orden después?', 'Sí. Mantén pulsada una foto y arrástrala sobre otra para intercambiarlas, sin perder el diseño.'],
      ],
    },
    en: {
      slug: 'online-photo-collage',
      title: 'How to make a photo collage online',
      description:
        'Fit five travel photos into a single frame. Pick a grid, crop each photo and download your finished collage without an account.',
      heading: 'Start with the picture that tells the story',
      example:
        'Try one landscape, two portraits and two close-ups. Give the landscape the widest frame and use the other four for people and details.',
      a: 'Choose Post and select five photos. For a square album, set the ratio to 1:1 before adjusting the crops.',
      b: 'Look for a layout with a wide middle cell. Place the landscape there and put the portraits in opposite corners.',
      c: 'Adjust the zoom in each cell. If a face touches an edge, zoom out or try a taller cell before exporting.',
      question: 'Why is part of a photo missing?',
      answer:
        'A frame can have a different aspect ratio from the original. Try a different layout before cropping out something important.',
      steps: ['Pick the photos', 'Find the grid', 'Crop and export'],
      shots: [
        'On the home page, choose Post (1) and press Choose photos and videos (2).',
        'Under Layout, this grid leaves a wide strip in the middle.',
        'Tap a photo and move Zoom to fit it in its frame.',
      ],
      more: [
        ['How many photos fit in a collage?', 'Up to 10 in a story and up to 20 in a post. Above six per image, stick to simple details: each cell gets small on a phone.'],
        ['Can I change the order later?', 'Yes. Press and hold one photo and drag it onto another to swap them and keep the layout.'],
      ],
    },
  },
  {
    image: 'tele',
    format: 'story',
    updated: '2026-12-24',
    es: {
      slug: 'collage-fotos-videos',
      title: 'Cómo combinar fotos y vídeos en un collage',
      description:
        'Mezcla una foto fija con un clip, recorta el movimiento y controla el sonido antes de exportar el resultado como vídeo.',
      heading: 'Una escena en movimiento',
      example:
        'Para un cumpleaños, combina una foto de grupo con el momento de soplar las velas. Una sola escena en movimiento ayuda a dirigir la mirada.',
      a: 'Elige Historia y selecciona la foto y el clip. Usa dos huecos y deja más espacio para el vídeo si hay varias personas en movimiento.',
      b: 'Recorta el inicio hasta justo antes de apagar las velas. Reproduce el resultado y comprueba que la acción completa queda dentro del encuadre.',
      c: 'Si añades un segundo clip, silencia el que tenga más ruido. Exporta como vídeo y reproduce el archivo guardado con sonido.',
      question: '¿Por qué no se mueve el collage que he guardado?',
      answer:
        'Una imagen fija conserva un solo fotograma. Exporta el montaje como vídeo desde un navegador actualizado para conservar el movimiento.',
      steps: ['Junta foto y clip', 'Recorta la acción', 'Cuida el sonido'],
      shots: [
        'En Diseño, Proporción da más espacio a uno de los dos huecos.',
        'Toca el vídeo y mueve los extremos de Recortar vídeo.',
        'El altavoz de cada vídeo activa o silencia su sonido.',
      ],
      more: [
        ['¿Qué pasa si un vídeo dura menos que otro?', 'Tú decides: el más corto puede congelarse en su último fotograma o repetirse hasta que acabe el otro.'],
        ['¿Qué navegador necesito para exportar vídeo?', 'Uno actualizado: Safari, Chrome o Edge. El vídeo se crea en tu dispositivo, así que un clip largo tarda más en un móvil antiguo.'],
      ],
    },
    en: {
      slug: 'photo-video-collage',
      title: 'How to combine photos and videos in a collage',
      description:
        'Pair a still photo with a moving clip, trim the action and balance sound before exporting a video collage.',
      heading: 'Let one moment move',
      example:
        'For a birthday story, pair a group portrait with a clip of someone blowing out the candles. A single moving scene keeps the focus clear.',
      a: 'Choose Story and select the photo and clip. Pick two frames and give the video more room if several people move through the shot.',
      b: 'Trim the start to just before the candles go out. Preview the result and check that the subject stays inside the frame throughout.',
      c: 'If you add another clip, mute the noisier one. Export as a video and play the saved file with sound on.',
      question: 'Why does my saved collage look still?',
      answer:
        'An image captures just one frame. Export as a video in an up-to-date browser to keep the motion.',
      steps: ['Pair photo and clip', 'Trim the action', 'Mind the sound'],
      shots: [
        'Under Layout, Ratio gives one of the two frames more room.',
        'Tap the video and drag both ends of the trim bar.',
        'The speaker on each video turns its sound on or off.',
      ],
      more: [
        ['What if one video is shorter than the other?', 'You choose: the shorter one can freeze on its last frame or loop until the other ends.'],
        ['Which browser do I need to export video?', 'An up-to-date one: Safari, Chrome or Edge. The video is made on your device, so a long clip takes more time on an older phone.'],
      ],
    },
  },
  {
    image: 'fotomaton',
    format: 'post',
    updated: '2026-12-24',
    es: {
      slug: 'collage-instagram',
      title: 'Cómo preparar un collage para Instagram',
      description:
        'Compara los formatos 1:1, 4:5 y 3:4 de tesela y aprende a organizar un antes y un después en una sola publicación.',
      heading: 'Dos fotos en una publicación',
      example:
        'Para mostrar el antes y el después de una habitación, usa fotos tomadas desde la misma posición. Busca una referencia fija, como una puerta, para igualar la escala.',
      a: 'Elige Post y deja una diapositiva. Usa 1:1 para una composición cuadrada o prueba 4:5 para ganar altura.',
      b: 'Elige dos huecos iguales. Alinea la puerta en ambas fotos y conserva el mismo margen entre las imágenes.',
      c: 'Prueba también 3:4 si el original es vertical. Descarga una sola imagen y comprueba el recorte en la vista previa de Instagram.',
      question: '¿Necesito un carrusel para publicar varias fotos juntas?',
      answer:
        'Una sola diapositiva reúne todas las fotos en un archivo. Añade diapositivas solo si quieres que el lector deslice para ver más.',
      steps: ['Elige la proporción', 'Iguala las dos fotos', 'Revisa el recorte'],
      shots: [
        'En la portada, las proporciones aparecen al elegir Post.',
        'En Diseño, elige dos huecos del mismo tamaño.',
        'Puedes cambiar de proporción en Diseño sin volver a empezar.',
      ],
      more: [
        ['¿Qué proporción elijo: 1:1, 4:5 o 3:4?', '1:1 es cuadrada, 4:5 gana altura y 3:4 es la más alta de las tres. Elige la que menos recorte tus fotos.'],
        ['¿Se pueden poner textos encima?', 'Sí, y también pegatinas y marcos. Para un antes y un después, basta una palabra corta en cada foto.'],
      ],
    },
    en: {
      slug: 'instagram-collage',
      title: 'How to make a collage for an Instagram post',
      description:
        'Compare square, 4:5 and 3:4 layouts and line up a before-and-after pair in one Instagram post.',
      heading: 'Two photos in one post',
      example:
        'For a room makeover, start with photos taken from the same spot. Use a fixed detail such as a doorway to match their scale.',
      a: 'Choose Post and keep one slide. Try 1:1 for a square composition or 4:5 for extra height.',
      b: 'Choose two equal frames. Line up the doorway in both pictures and keep the spacing even.',
      c: 'Try 3:4 for tall originals. Download one image and check the crop in Instagram’s preview before posting.',
      question: 'Do I need a carousel to post several photos together?',
      answer:
        'A single slide combines every photo into one file. Add slides only if you want viewers to swipe through the post.',
      steps: ['Choose the ratio', 'Match both photos', 'Check the crop'],
      shots: [
        'On the home page, the ratios appear once you choose Post.',
        'Under Layout, pick two frames of the same size.',
        'You can switch ratio under Layout without starting again.',
      ],
      more: [
        ['Which ratio should I pick: 1:1, 4:5 or 3:4?', '1:1 is square, 4:5 adds height and 3:4 is the tallest of the three. Pick the one that crops your photos least.'],
        ['Can I add text on top?', 'Yes, plus stickers and frames. For a before-and-after, one short word per photo is enough.'],
      ],
    },
  },
  {
    image: 'carrusel',
    format: 'carousel',
    updated: '2026-12-24',
    es: {
      slug: 'carrusel-instagram',
      title: 'Cómo crear un carrusel panorámico en Instagram',
      description:
        'Crea tres diapositivas conectadas por una sola foto. Aprende dónde colocar los cortes y en qué orden publicar las imágenes.',
      heading: 'Una panorámica en tres partes',
      example:
        'Con tres diapositivas de 4:5, el lienzo completo tiene una proporción de 12:5. Si cada pieza mide 1080 × 1350 píxeles, la composición completa mide 3240 × 1350.',
      a: 'Elige Post, selecciona 4:5 y sube Diapositivas a tres. Añade una foto horizontal que tenga espacio a ambos lados del motivo principal.',
      b: 'Extiende la imagen sobre las líneas discontinuas. Deja los rostros y las letras dentro de una sola pieza y haz que el horizonte atraviese los cortes.',
      c: 'Exporta y revisa los bordes de las tres imágenes. Selecciónalas de izquierda a derecha en Instagram y conserva el mismo recorte en todas.',
      question: '¿Cómo evito un salto al deslizar?',
      answer:
        'Comprueba que el horizonte queda a la misma altura en ambos lados de cada corte. Si Instagram recorta una imagen de forma distinta, vuelve a elegir la misma proporción para las tres piezas.',
      steps: ['Prepara las diapositivas', 'Cruza los cortes', 'Publica en orden'],
      shots: [
        'En la portada, elige 4:5 (1) y sube Diapositivas a 3 (2).',
        'Las líneas discontinuas marcan dónde se corta cada diapositiva.',
        'Pulsa Exportar arriba y confirma aquí.',
      ],
      more: [
        ['¿Cuántas diapositivas uso?', 'Tres bastan para la mayoría de panorámicas. Con más, la foto se amplía y necesita más resolución para verse nítida.'],
        ['¿Puedo añadir otras fotos sobre la panorámica?', 'Sí. Colócalas dentro de una diapositiva o cruzando un corte, para invitar a seguir deslizando.'],
      ],
    },
    en: {
      slug: 'instagram-carousel',
      title: 'How to make a seamless Instagram carousel',
      description:
        'Split one panoramic photo across three slides. Place the seams, export the images and publish them in the right order.',
      heading: 'One panorama across three slides',
      example:
        'Three 4:5 slides form a 12:5 canvas. At 1080 × 1350 pixels per slide, the full image measures 3240 × 1350.',
      a: 'Choose Post, set the ratio to 4:5 and increase Slides to three. Choose a landscape with room on both sides of your subject.',
      b: 'Extend the photo across the dashed lines. Keep faces and lettering clear of the seams and let the horizon run through them.',
      c: 'Export the three images and check adjoining edges. Select them from left to right on Instagram and keep the same crop on every slide.',
      question: 'How do I avoid a jump between slides?',
      answer:
        'Check that the horizon meets at the same height on both sides of each seam. If Instagram crops one image differently, select the same ratio for all three.',
      steps: ['Set up the slides', 'Cross the seams', 'Post in order'],
      shots: [
        'On the home page, choose 4:5 (1) and raise Slides to 3 (2).',
        'The dashed lines show where each slide is cut.',
        'Press Export at the top and confirm here.',
      ],
      more: [
        ['How many slides should I use?', 'Three are enough for most panoramas. With more, the photo is enlarged and needs a higher resolution to stay sharp.'],
        ['Can I add other photos over the panorama?', 'Yes. Place them inside one slide or across a seam to invite people to keep swiping.'],
      ],
    },
  },
  {
    image: 'historia',
    format: 'story',
    updated: '2026-12-24',
    es: {
      slug: 'collage-historias',
      title: 'Cómo crear un collage para historias en 9:16',
      description:
        'Diseña una historia vertical con tres fotos, deja espacio para los controles de la aplicación y comprueba el resultado en el móvil.',
      heading: 'Cuenta un día en tres fotos',
      example:
        'Prueba una secuencia de mañana, tarde y noche. Utiliza una imagen amplia para situar la escena y dos detalles para completar el relato.',
      a: 'Elige Historia. El formato 9:16 corresponde, por ejemplo, a 1080 × 1920 píxeles. Selecciona las tres fotos en el orden del relato.',
      b: 'Coloca cada momento en una franja. Mantén caras y textos importantes lejos de los bordes superior e inferior, donde suelen aparecer los controles.',
      c: 'Exporta y abre la imagen a pantalla completa. Comprueba que se lee sin ampliar antes de compartirla como historia o estado de WhatsApp.',
      question: '¿Puedo reutilizarla como publicación cuadrada?',
      answer:
        'Sí, pero cambia a Post y revisa el encuadre de cada imagen. Un recorte cuadrado del archivo vertical puede eliminar el principio o el final de la historia.',
      steps: ['Ordena el relato', 'Reparte las franjas', 'Míralo en el móvil'],
      shots: [
        'En la portada, elige Historia (1) y pulsa Elegir fotos y vídeos (2).',
        'Deja libres estas dos zonas: ahí van el perfil (1) y la respuesta (2).',
        'Antes de exportar, este botón muestra la historia a pantalla completa.',
      ],
      more: [
        ['¿Vale para TikTok, Reels y WhatsApp?', 'Sí. El formato 9:16 es el mismo en Stories de Instagram y Facebook, Reels, TikTok, Shorts y estados de WhatsApp.'],
        ['¿Y si tengo fotos para varias historias?', 'Puedes preparar varias en el mismo proyecto y exportarlas todas de una vez.'],
      ],
    },
    en: {
      slug: 'story-collage',
      title: 'How to make a 9:16 story collage',
      description:
        'Arrange three photos in a vertical story, leave space for app controls and preview the result on a phone.',
      heading: 'Tell a day in three photos',
      example:
        'Try a morning, afternoon and evening sequence. Use a wide shot to set the scene and two details to finish the story.',
      a: 'Choose Story. A 9:16 canvas can measure 1080 × 1920 pixels, for example. Select your three pictures in story order.',
      b: 'Place each moment in its own strip. Keep faces and important words away from the top and bottom edges where app controls often appear.',
      c: 'Export and view the image full screen. Check that you can read it without zooming before sharing it as a story or WhatsApp Status.',
      question: 'Can I reuse this as a square post?',
      answer:
        'Yes. Switch to Post and check each frame again. Cropping the finished vertical image to a square can cut off the beginning or end of your story.',
      steps: ['Order the story', 'Split the strips', 'Check it on a phone'],
      shots: [
        'On the home page, choose Story (1) and press Choose photos and videos (2).',
        'Keep these two areas clear: the profile (1) and the reply box (2) go there.',
        'Before exporting, this button shows the story full screen.',
      ],
      more: [
        ['Does it work for TikTok, Reels and WhatsApp?', 'Yes. 9:16 is the same for Instagram and Facebook Stories, Reels, TikTok, Shorts and WhatsApp Status.'],
        ['What if I have photos for several stories?', 'You can prepare several in one project and export them all at once.'],
      ],
    },
  },
  {
    image: 'camara',
    format: 'post',
    updated: '2026-12-24',
    es: {
      slug: 'collage-sin-marca-de-agua',
      title: 'Cómo guardar un collage sin marca de agua',
      description:
        'Exporta un diseño limpio sin registro. Comprueba los bordes, la nitidez y las diferencias entre el original y la copia compartida.',
      heading: 'Conserva una copia limpia',
      example:
        'tesela no añade una firma al exportar. Para imprimir dos fotos de familia o enviarlas en un mensaje, guarda primero el archivo original del montaje.',
      a: 'Elige dos fotos propias en su resolución original. Si ya llevan un sello o un texto incorporado, ese elemento seguirá en la imagen.',
      b: 'Prepara el diseño y revisa las esquinas. Si has añadido texto o pegatinas, retira los que no quieras conservar.',
      c: 'Usa la descarga del editor en lugar de una captura de pantalla. Abre el archivo y amplía las caras para revisar la nitidez antes de enviarlo.',
      question: '¿Tengo que pagar para quitar el logotipo de tesela?',
      answer:
        'No. La exportación es gratuita y no añade logotipo. Las aplicaciones de mensajería pueden comprimir la copia que envías, así que conserva la descarga original.',
      steps: ['Parte del original', 'Revisa el diseño', 'Descarga el archivo'],
      shots: [
        'Toca una foto para ver su resolución original.',
        'En Encima están los textos y pegatinas que hayas añadido.',
        'Elige la resolución (1) y pulsa Exportar (2).',
      ],
      more: [
        ['¿Se suben mis fotos para quitar la marca?', 'No hay nada que quitar ni que subir: el collage se crea en tu dispositivo y sale limpio desde el principio.'],
        ['¿Con qué calidad se guarda?', 'Con la mejor que permitan tus archivos, hasta 4K.'],
      ],
    },
    en: {
      slug: 'collage-without-watermark',
      title: 'How to save a collage without a watermark',
      description:
        'Export a clean copy without signing up. Check the edges, sharpness and differences between the original file and a shared copy.',
      heading: 'Keep a clean master copy',
      example:
        'tesela adds no signature on export. If you plan to print two family photos or send them in a message, save the original collage file first.',
      a: 'Choose two of your own full-resolution photos. A stamp or caption already embedded in a source image will remain visible.',
      b: 'Arrange the layout and check the corners. Remove any text or stickers you added but no longer want.',
      c: 'Download from the editor instead of taking a screenshot. Open the file and zoom in on faces to check sharpness before sending.',
      question: 'Do I have to pay to remove the tesela logo?',
      answer:
        'No. Export is free and adds no logo. Messaging apps may compress the copy you send, so keep the original download.',
      steps: ['Start from the original', 'Check the layout', 'Download the file'],
      shots: [
        'Tap a photo to see its original resolution.',
        'On top lists any text and stickers you added.',
        'Choose the resolution (1) and press Export (2).',
      ],
      more: [
        ['Are my photos uploaded to remove the mark?', 'There is nothing to remove or upload: the collage is made on your device and comes out clean from the start.'],
        ['What quality is it saved in?', 'The best your files allow, up to 4K.'],
      ],
    },
  },
];
