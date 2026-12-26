import type { SurveyKind, SurveyQuestion } from './api';

export const newId = () => crypto.randomUUID();

type Extra = Partial<Omit<SurveyQuestion, 'options' | 'rows'>> & {
  options?: string[];
  rows?: string[];
};
const named = (list: string[] = []) => list.map((text) => ({ id: newId(), text }));

const ask = (kind: SurveyKind, text: string, { options, rows, ...more }: Extra = {}) => ({
  id: newId(),
  kind,
  text,
  required: true,
  options: named(options),
  rows: named(rows),
  hidden: false,
  page: false,
  if: null,
  ...more,
});
const free = { required: false };

export interface SurveyStarter {
  name: string;
  detail: string;
  title: string;
  text: string;
  questions: () => SurveyQuestion[];
}

export const surveyStarters: SurveyStarter[] = [
  {
    name: 'Satisfacción del curso',
    detail: '8 preguntas',
    title: '¿Qué te pareció el curso?',
    text: 'Tu opinión nos ayuda a mejorar. Toma **2 minutos**.',
    questions: () => {
      const score = ask('STARS', '¿Cómo calificas el curso?');
      return [
        score,
        ask('MANY', '¿Qué te sirvió más?', {
          options: ['Los casos reales', 'Los videos', 'La práctica', 'El docente'],
        }),
        ask('TEXT', '¿Qué mejorarías?', {
          ...free,
          if: { question: score.id, op: 'MAX', value: 3 },
        }),
        ask('TABLE', '¿Qué tan de acuerdo estás?', {
          rows: [
            'El ritmo fue adecuado',
            'Los materiales fueron claros',
            'Las actividades me ayudaron a aprender',
          ],
        }),
        ask('YESNO', '¿El curso fue lo que esperabas?'),
        ask('ONE', '¿Cuánto tiempo le dedicaste por semana?', {
          options: ['Menos de 1 hora', 'De 1 a 3 horas', 'Más de 3 horas'],
        }),
        ask('NPS', '¿Qué tan probable es que lo recomiendes?'),
        ask('TEXT', '¿Quieres decirnos algo más?', free),
      ];
    },
  },
  {
    name: 'Antes de empezar',
    detail: 'Qué esperan y qué saben',
    title: 'Antes de empezar',
    text: 'Cuéntanos qué sabes y qué esperas. No tiene nota.',
    questions: () => [
      ask('SCALE', '¿Cuánto sabes hoy de este tema?'),
      ask('TEXT', '¿Qué esperas aprender?'),
      ask('YESNO', '¿Llevaste antes un curso parecido?'),
      ask('MANY', '¿Cómo aprendes mejor?', {
        options: ['Leyendo', 'Con videos', 'Practicando', 'Conversando con otros'],
      }),
      ask('ONE', '¿Desde dónde vas a estudiar?', {
        options: ['Celular', 'Computadora', 'Tableta'],
      }),
    ],
  },
  {
    name: 'Evaluación del docente',
    detail: '6 preguntas',
    title: 'Evaluación del docente',
    text: 'Responde con sinceridad: ayuda a que las próximas clases sean mejores.',
    questions: () => [
      ask('STARS', '¿Cómo calificas a tu docente?'),
      ask('TABLE', '¿Qué tan de acuerdo estás?', {
        rows: [
          'Explica con claridad',
          'Responde las dudas',
          'Domina el tema',
          'Trata con respeto a todos',
        ],
      }),
      ask('SCALE', '¿Cuánto te ayudaron sus comentarios a tus trabajos?'),
      ask('YESNO', '¿Cumplió con el horario?'),
      ask('TEXT', '¿Qué hace bien?', free),
      ask('TEXT', '¿Qué podría mejorar?', free),
    ],
  },
  {
    name: 'Clima y seguridad',
    detail: '10 preguntas',
    title: 'Clima y seguridad',
    text: 'Queremos saber cómo te sientes en tu área y qué tan segura es.',
    questions: () => [
      ask('STARS', '¿Cómo calificas el ambiente de tu área?'),
      ask('TABLE', '¿Qué tan de acuerdo estás?', {
        rows: ['Me tratan con respeto', 'Puedo decir lo que pienso', 'Trabajamos en equipo'],
      }),
      ask('YESNO', '¿Recibiste el equipo de protección que necesitas?'),
      ask('YESNO', '¿Sabes a quién avisar si ves un riesgo?'),
      ask('SCALE', '¿Qué tan seguro es tu puesto de trabajo?'),
      ask('MANY', '¿Qué riesgos hay en tu área?', {
        options: ['Caídas', 'Golpes', 'Ruido', 'Sustancias', 'Electricidad', 'Posturas'],
      }),
      ask('ORDER', 'Ordena qué deberíamos mejorar primero', {
        options: ['Señalización', 'Orden y limpieza', 'Equipo de protección', 'Capacitación'],
      }),
      ask('YESNO', '¿Viste un accidente en los últimos 3 meses?'),
      ask('NPS', '¿Qué tan probable es que recomiendes trabajar aquí?'),
      ask('TEXT', '¿Qué propones para mejorar?', free),
    ],
  },
];

export const blankQuestion = (kind: SurveyKind): SurveyQuestion => ({
  ...ask(kind, ''),
  options: ['ONE', 'MANY', 'ORDER'].includes(kind) ? named(['', '']) : [],
  rows: kind === 'TABLE' ? named(['', '']) : [],
});

/** Una igual, que ya es otra: sus opciones también, y la condición sigue siendo la misma. */
export const copyOf = (q: SurveyQuestion): SurveyQuestion => ({
  ...q,
  id: newId(),
  options: q.options.map((o) => ({ ...o, id: newId() })),
  rows: (q.rows ?? []).map((o) => ({ ...o, id: newId() })),
});
