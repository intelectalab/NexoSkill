import type { Sticker } from './art';

/** Lecturas de dos o tres frases, escritas para NexoSkill. La respuesta siempre está en el texto. */
export const readings: { text: string; ask: string; right: string; wrong: [string, string] }[] = [
  {
    text: 'Killa sembró tres semillas en una maceta. A la semana salieron dos plantas. La tercera salió después de la lluvia.',
    ask: '¿Cuándo salió la tercera planta?',
    right: 'Después de la lluvia',
    wrong: ['A la semana', 'El mismo día'],
  },
  {
    text: 'El río creció por la noche. Por eso el puente amaneció cerrado y los niños llegaron tarde a la escuela.',
    ask: '¿Por qué cerraron el puente?',
    right: 'Porque creció el río',
    wrong: ['Porque era feriado', 'Porque se rompió'],
  },
  {
    text: 'Tomás guarda una moneda cada domingo. Quiere comprar un cuaderno de dibujo para su hermana.',
    ask: '¿Para quién es el cuaderno?',
    right: 'Para su hermana',
    wrong: ['Para él', 'Para su maestra'],
  },
  {
    text: 'La llama camina despacio por el cerro. Lleva lana al mercado y vuelve con sal antes de que oscurezca.',
    ask: '¿Qué trae la llama del mercado?',
    right: 'Sal',
    wrong: ['Lana', 'Agua'],
  },
  {
    text: 'Rosa olvidó su paraguas. Esperó en la biblioteca hasta que dejó de llover y leyó un cuento entero.',
    ask: '¿Dónde esperó Rosa?',
    right: 'En la biblioteca',
    wrong: ['En su casa', 'En el mercado'],
  },
  {
    text: 'Primero lavamos las papas. Luego las cortamos. Al final las pusimos en la olla con un poco de sal.',
    ask: '¿Qué hicieron primero?',
    right: 'Lavar las papas',
    wrong: ['Cortar las papas', 'Poner la sal'],
  },
  {
    text: 'El búho duerme de día y caza de noche. Sus ojos grandes le ayudan a ver con poca luz.',
    ask: '¿Cuándo duerme el búho?',
    right: 'De día',
    wrong: ['De noche', 'Nunca'],
  },
  {
    text: 'Mi abuelo arregla bicicletas. No cobra a los niños: les pide que cuiden los árboles de la plaza.',
    ask: '¿Qué pide el abuelo a los niños?',
    right: 'Cuidar los árboles',
    wrong: ['Una moneda', 'Barrer el taller'],
  },
];

/** Los nombres en inglés de los dibujos que un niño ya conoce. */
export const english: Partial<Record<Sticker, string>> = {
  cat: 'cat',
  fish: 'fish',
  duck: 'duck',
  bear: 'bear',
  bee: 'bee',
  apple: 'apple',
  sun: 'sun',
  moon: 'moon',
  star: 'star',
  flower: 'flower',
  house: 'house',
  boat: 'boat',
  tree: 'tree',
  butterfly: 'butterfly',
};

export const science: { ask: string; right: string; wrong: [string, string]; after: string }[] = [
  {
    ask: '¿Qué parte de la planta toma el agua del suelo?',
    right: 'La raíz',
    wrong: ['La hoja', 'La flor'],
    after: 'La raíz toma el agua del suelo.',
  },
  {
    ask: '¿Qué animal es un insecto?',
    right: 'La abeja',
    wrong: ['La araña', 'El caracol'],
    after: 'La abeja tiene seis patas: es un insecto.',
  },
  {
    ask: '¿Cómo respiran los peces?',
    right: 'Por branquias',
    wrong: ['Por pulmones', 'Por las aletas'],
    after: 'Los peces respiran por branquias.',
  },
  {
    ask: '¿Qué pasa con el hielo al calentarse?',
    right: 'Se derrite',
    wrong: ['Se congela', 'Se oxida'],
    after: 'Con el calor, el hielo pasa a ser agua.',
  },
  {
    ask: '¿Qué órgano bombea la sangre?',
    right: 'El corazón',
    wrong: ['El estómago', 'El pulmón'],
    after: 'El corazón bombea la sangre.',
  },
  {
    ask: '¿Cuál de estos animales pone huevos?',
    right: 'El pato',
    wrong: ['El gato', 'La llama'],
    after: 'El pato nace de un huevo.',
  },
  {
    ask: '¿Alrededor de qué gira la Tierra?',
    right: 'Del Sol',
    wrong: ['De la Luna', 'De Marte'],
    after: 'La Tierra da una vuelta al Sol cada año.',
  },
  {
    ask: '¿Qué animal come solo plantas?',
    right: 'La llama',
    wrong: ['El puma', 'El búho'],
    after: 'La llama es herbívora: come plantas.',
  },
  {
    ask: '¿Qué necesita una planta para hacer su alimento?',
    right: 'Luz',
    wrong: ['Sal', 'Ruido'],
    after: 'Con luz, agua y aire la planta hace su alimento.',
  },
  {
    ask: '¿Qué metal atrae un imán?',
    right: 'El hierro',
    wrong: ['El oro', 'El cobre'],
    after: 'El imán atrae al hierro.',
  },
];
