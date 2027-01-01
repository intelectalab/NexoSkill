import type { HowTo } from '../institution/guides';

/** Cómo se arma un tipo de pregunta que no se entiende solo con verlo. Los demás no llevan botón. */
export const kindGuides: Partial<Record<string, HowTo>> = {
  board: {
    what: 'Para que el alumno coloque o señale cosas sobre una imagen: las partes de un diagrama, las piezas de una máquina, los objetos de una escena. No es para leer: es para hacer.',
    steps: [
      'Pon la imagen de fondo en «Fondo», o parte de una plantilla.',
      'Elige qué tiene que hacer el alumno: tocar lo correcto o arrastrar cada cosa a su lugar.',
      'Agrega las piezas, que pueden ser textos, dibujos o fotos, y marca qué hace cada una.',
      'Si es de arrastrar, marca también los lugares donde van.',
      'Escribe la retroalimentación de cada pieza y la general. Puedes grabar un audio o enlazar uno.',
    ],
    example:
      'Subes la foto de un corazón, marcas cuatro lugares y creas cuatro etiquetas de texto: aurícula derecha, ventrículo izquierdo, aorta y vena cava. El alumno arrastra cada una a su sitio, oye si acertó, y en las que falla escucha tu retroalimentación.',
    notes: [
      'Imágenes: JPG, PNG y WebP. Si tu diagrama está en SVG, expórtalo a PNG.',
      'Audio: MP3, M4A, OGG, WAV y WebM. Video: MP4 y WebM.',
      'Hasta 40 cosas en una lámina. Si necesitas más, divídela en dos.',
      '¿Solo quieres poner nombres sobre una foto? Es más rápido el tipo «Rotular un diagrama».',
    ],
  },
  label_image: {
    what: 'Para que el alumno ponga su nombre a cada parte de una foto o un plano. Es la forma más rápida de rotular: solo marcas puntos y escribes nombres.',
    steps: [
      'Elige la foto y toca encima cada parte: aparece un punto con su número.',
      'Escribe el nombre de cada punto y, si quieres, su retroalimentación. Puedes agregar nombres de más para que no salga por descarte.',
      'Decide si suena al acertar y al fallar. En un cuestionario que se corrige al final no se dice nada antes.',
    ],
    example:
      'La foto de un extintor con cinco puntos. El alumno lleva «manómetro», «seguro» y los demás a su sitio, y en el que falla escucha tu audio.',
    notes: [
      'De 2 a 12 puntos, y hasta 6 nombres de más.',
      '¿Quieres arrastrar fotos o dibujos en vez de nombres, o que toque lo correcto? Usa «Lámina interactiva».',
    ],
  },
};
