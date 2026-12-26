import type { ForumMode, SharedSettings } from '../../participation/api';
import { surveyStarters } from '../../participation/surveyStarters';
import type { ItemType } from '../api';
import type { Values } from './values';

/** Un punto de partida: carga textos de ejemplo que el docente cambia. */
export interface Starter {
  name: string;
  detail?: string;
  values: (now: Values) => Partial<Values>;
}

const text = (name: string, title: string, body: string, detail?: string): Starter => ({
  name,
  ...(detail && { detail }),
  values: () => ({ title, text: body }),
});
const forum = (
  name: string,
  title: string,
  body: string,
  mode: ForumMode,
  more: Partial<SharedSettings['FORUM']> = {},
): Starter => ({
  name,
  values: () => ({ title, shared: { text: body, attach: true, mode, ...more } }),
});
const wall = (name: string, title: string, body: string, columns: string[]): Starter => ({
  name,
  values: () => ({
    title,
    shared: {
      text: body,
      review: true,
      social: true,
      columns: columns.map((label) => ({ label })),
    },
  }),
});
const choice = (
  name: string,
  title: string,
  body: string,
  options: string[],
  capacity: number | null = null,
): Starter => ({
  name,
  values: () => ({
    title,
    shared: {
      text: body,
      results: 'AFTER',
      change: true,
      options: options.map((label) => ({ label, capacity })),
    },
  }),
});
const book = (name: string, titles: string[]): Starter => ({
  name,
  values: () => ({ pages: titles.map((title) => ({ title, body: '' })) }),
});

export const starters: Partial<Record<ItemType, Starter[]>> = {
  LABEL: [
    text(
      'Bienvenida',
      'Bienvenida',
      '# Te damos la bienvenida\n\nEn este módulo vas a aprender a **[escribe qué aprenderá]**. Empieza por la primera actividad y avanza a tu ritmo.',
    ),
    text(
      'Indicación',
      'Antes de empezar',
      'Antes de empezar el módulo, **descarga la guía** y ten a mano tu cuaderno.',
    ),
    text(
      'Aviso destacado',
      'Importante',
      '::: aviso\n**Importante:** escribe aquí lo que nadie debe pasar por alto.\n:::',
    ),
  ],
  TEXT: [
    text(
      'Lección',
      '',
      '# Qué vas a aprender\n\nEscribe en una o dos líneas lo que podrá hacer al terminar.\n\n# La idea principal\n\nExplica el tema con tus palabras.\n\n# Un ejemplo\n\nCuenta un caso real y qué se hizo.\n\n# Para recordar\n\n- Primera idea\n- Segunda idea\n- Tercera idea',
      'Objetivo, idea principal, ejemplo y resumen',
    ),
    text(
      'Guía de laboratorio',
      '',
      '# Objetivo\n\nQué se va a comprobar.\n\n# Materiales\n\n- Material 1\n- Material 2\n\n# Procedimiento\n\n1. Primer paso\n2. Segundo paso\n3. Tercer paso\n\n::: aviso\n**Cuidado:** escribe aquí las medidas de seguridad.\n:::\n\n# Resultados\n\n| Medida | Valor |\n|---|---|\n| 1 |  |\n| 2 |  |\n\n# Conclusiones\n\nQué se comprobó y por qué.',
      'Materiales, pasos, seguridad y resultados',
    ),
    text(
      'Bienvenida',
      'Bienvenida al curso',
      '# Te damos la bienvenida\n\nCuenta quién eres y de qué trata el curso.\n\n# Cómo vamos a trabajar\n\n- Cada semana se abre un módulo.\n- Puedes preguntar en el foro.\n\n# Qué necesitas\n\n- Un cuaderno\n- Conexión a internet',
      'Quién eres, cómo se trabaja y qué necesita',
    ),
  ],
  BOOK: [
    book('Manual', ['Introducción', 'Conceptos', 'Paso a paso', 'Preguntas frecuentes']),
    book('Unidad de estudio', [
      'Introducción',
      'Conceptos',
      'Ejercicios resueltos',
      'Para practicar',
      'Resumen',
    ]),
  ],
  FORUM: [
    forum(
      'Debate',
      'Un caso para conversar',
      '¿Qué harías tú en este caso? Da tu opinión con **un ejemplo** y comenta la de un compañero.',
      'ONE',
      { first: true, complete: 'BOTH' },
    ),
    forum(
      'Preguntas y respuestas',
      'Dudas del curso',
      'Pregunta aquí lo que no quedó claro. Si sabes la respuesta de otra persona, ayúdala.',
      'QA',
    ),
    forum(
      'Preséntate',
      'Preséntate',
      'Cuéntanos **quién eres**, a qué te dedicas y qué esperas de este curso.',
      'ONE',
    ),
  ],
  WALL: [
    wall(
      'Galería de trabajos',
      'Galería de trabajos',
      'Sube una foto de tu trabajo y cuenta en una línea cómo lo hiciste.',
      [],
    ),
    wall('Lluvia de ideas', 'Lluvia de ideas', 'Escribe tus ideas. Todas valen.', [
      'Ideas',
      'En marcha',
      'Listo',
    ]),
    wall('Antes y después', 'Antes y después', 'Sube una foto de antes y otra de después.', [
      'Antes',
      'Después',
    ]),
  ],
  CHOICE: [
    choice('Votación', 'Votación', '¿Con cuál estás de acuerdo?', ['Sí', 'No', 'No estoy seguro']),
    choice(
      'Elegir horario',
      'Horario de la clase de dudas',
      '¿Qué horario prefieres para la clase de dudas?',
      ['Martes 19:00', 'Jueves 19:00', 'Sábado 10:00'],
    ),
    choice(
      'Formar grupos',
      'Elige tu grupo',
      'Elige tu grupo. Cuando se llena, ya no recibe a nadie más.',
      ['Grupo 1', 'Grupo 2', 'Grupo 3', 'Grupo 4'],
      5,
    ),
  ],
  SURVEY: surveyStarters.map((s) => ({
    name: s.name,
    detail: s.detail,
    values: (now) => ({
      title: s.title,
      shared: {
        ...(now.shared as SharedSettings['SURVEY']),
        text: s.text,
        questions: s.questions(),
      },
    }),
  })),
};
