import { classify } from './classify';
import { crossword } from './crossword';
import type { AnyKind } from './define';
import { dragWords } from './dragWords';
import { memoryPairs, recallCards, timeAttack } from './games';
import { markWords } from './markWords';
import { matching } from './matching';
import { multi, single } from './options';
import { ordering } from './ordering';
import { audioDialog, audioSingle, reading } from './questionnaire';
import { trueFalse } from './trueFalse';
import { dictation, speak } from './voice';
import { wordSearch } from './wordSearch';
import { essay, numeric, shortText } from './written';

/** Los grupos de ALCANCE.md, con los tipos que ya funcionan. S08 y S09 agregan los suyos aquí. */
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
    kinds: { reading, audio_single: audioSingle, dictation, audio_dialog: audioDialog, speak },
    pending: [],
  },
  {
    name: 'Juegos',
    kinds: {
      drag_classify: classify,
      mark_words: markWords,
      crossword,
      wordsearch: wordSearch,
      memory_pairs: memoryPairs,
      recall_cards: recallCards,
      time_attack: timeAttack,
    },
    pending: [],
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
