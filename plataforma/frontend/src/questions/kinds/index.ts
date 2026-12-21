import type { AnyKind } from './define';
import { dragWords } from './dragWords';
import { matching } from './matching';
import { multi, single } from './options';
import { ordering } from './ordering';
import { trueFalse } from './trueFalse';
import { essay, numeric, shortText } from './written';

/** Los grupos de ALCANCE.md, con los tipos que ya funcionan. S07 a S09 agregan los suyos aquí. */
export const groups: { name: string; kinds: Record<string, AnyKind>; pending: string[] }[] = [
  {
    name: 'Para cualquier curso',
    kinds: {
      single,
      tf: trueFalse,
      multi,
      match: matching,
      order: ordering,
      drag_words: dragWords,
      essay,
      numeric,
      short_text: shortText,
    },
    pending: [],
  },
  {
    name: 'Lectura e idiomas',
    kinds: {},
    pending: ['Lectura con preguntas', 'Escuchar y elegir', 'Dictado', 'Conversación', 'Hablar'],
  },
  {
    name: 'Juegos',
    kinds: {},
    pending: [
      'Clasificar',
      'Marcar palabras',
      'Crucigrama',
      'Sopa de letras',
      'Memoria',
      'Tarjetas',
      'Contrarreloj',
    ],
  },
  {
    name: 'Explorar y decidir',
    kinds: {},
    pending: [
      'Decisiones con consecuencias',
      'Escena con pausas',
      'Encuentra en la imagen',
      'Antes y después',
      'Línea del tiempo',
      'Armar el gráfico',
      'Tocar el dibujo',
      'Caso clínico',
      'Escalera segura',
    ],
  },
  {
    name: 'Matemática y ciencias',
    kinds: {},
    pending: [
      'Fórmula',
      'Paso a paso',
      'Balanza',
      'Pintar partes',
      'Mover una curva',
      'Número con unidad',
      'Problema por etapas',
      'Relacionar con gráficos',
      'Desarrollo paso a paso',
      'Circuito con incisos',
    ],
  },
];

export const kinds: Record<string, AnyKind> = Object.assign({}, ...groups.map((g) => g.kinds));
