import type { Level } from '../theme/palette';
import type { CourseTopic, Length } from './coursesApi';
import { credits } from './texts';

const audiences: Partial<Record<Level, string[]>> = {
  KINDER: ['3 años', '4 años', '5 años'],
  PRIMARY: ['Primaria, 1.° a 3.°', 'Primaria, 4.° a 6.°'],
  SCHOOL: ['Primaria, 1.° a 3.°', 'Primaria, 4.° a 6.°', 'Secundaria'],
  HIGHER: ['Primeros ciclos', 'Ciclos intermedios', 'Últimos ciclos'],
  COMPANY: ['Personal nuevo', 'Personal con experiencia', 'Jefes y supervisores'],
};
export const audiencesOf = (level: Level) =>
  audiences[level] ?? ['Nivel básico', 'Nivel intermedio', 'Nivel avanzado'];

const lengths: Record<Length, string> = { SHORT: 'Corto', MEDIUM: 'Medio', LONG: 'Largo' };

export const courseTexts = {
  open: 'Crear curso con IA',
  title: 'Crear un curso con IA',
  about: '¿De qué trata el curso?',
  example: 'Por ejemplo, atención de reclamos en tienda',
  exampleKids: 'Por ejemplo, los animales de la granja',
  audience: 'Para quién',
  level: 'Nivel',
  levels: { 1: 'Básico', 2: 'Intermedio', 3: 'Avanzado' },
  count: 'Cantidad de temas',
  length: 'Largo de cada lección',
  lengthKids: 'Largo de cada cuento',
  lengths,
  questions: 'Preguntas por tema',
  noQuestions: 'Ninguna',
  material: 'Material de apoyo (opcional)',
  materialHint: 'Pega tu temario o manual y la IA usará solo eso.',
  whole: (n: number) =>
    `El curso completo costará ${credits(n)} en total, y lo confirmas después de ver los temas.`,
  propose: 'Proponer temas',
  thinking: 'Pensando los temas. Tarda menos de un minuto.',
  seeExample: 'Ver un ejemplo gratis',

  fix: 'Corrige los títulos, quita lo que no va o agrega otro. Aún no se escribe el contenido.',
  fixExample: 'Corrige los títulos o quita lo que no va.',
  isExample: 'Es un ejemplo.',
  free: 'No gasta créditos.',
  name: 'Nombre del curso',
  topicTitle: (n: number) => `Título del tema ${String(n)}`,
  topicAim: (n: number) => `Qué aprende en el tema ${String(n)}`,
  remove: (n: number) => `Quitar el tema ${String(n)}`,
  add: 'Agregar tema',
  sum: (n: number, questions: number, kids: boolean) =>
    `${n === 1 ? 'Es 1 tema' : `Son ${String(n)} temas`} con su ${kids ? 'cuento' : 'lección'}${questions > 0 ? ` y ${String(questions)} preguntas${n === 1 ? '' : ' cada uno'}` : ''}.`,
  create: 'Crear el contenido',
  back: 'Volver',

  state: (topic: CourseTopic) => {
    if (topic.state === 'WRITING') return 'Escribiendo…';
    if (topic.state === 'WAITING') return 'En espera';
    if (topic.state === 'FAILED') return 'No se pudo. No se cobró';
    const { questions: n, discarded: bad } = topic;
    return `Listo${n > 0 ? `, ${n === 1 ? '1 pregunta' : `${String(n)} preguntas`}` : ''}${bad > 0 ? `. ${bad === 1 ? '1 no pasó la revisión y no se cobró' : `${String(bad)} no pasaron la revisión y no se cobraron`}` : ''}`;
  },
  progress: 'Temas escritos',
  canClose: 'Puedes cerrar esta ventana. Te avisamos al terminar.',
  missing: 'Faltan temas.',
  finish: (n: number) => `Crear el curso con ${n === 1 ? '1 tema' : `${String(n)} temas`}`,
  retry: 'Intentar los que faltan',
  close: 'Cerrar',
  done: 'Curso creado como borrador',
  doneAbout: (n: number) =>
    `Tiene ${n === 1 ? '1 tema' : `${String(n)} temas`}. Léelo antes de publicarlo: la IA puede equivocarse.`,
  reviewNow: 'Revisar ahora',
  later: 'Después',

  review: {
    waiting: (n: number) =>
      n === 1
        ? '1 contenido creado con IA por revisar'
        : `${String(n)} contenidos creados con IA por revisar`,
    hidden: 'Tus alumnos no los ven hasta que los apruebes.',
    go: 'Revisar',
    title: 'Revisar lo creado con IA',
    left: (section: string, n: number) =>
      `${section}: ${n === 1 ? 'queda 1' : `quedan ${String(n)}`} por revisar`,
    itemTitle: 'Título',
    text: 'Contenido',
    check: 'Comprueba que la respuesta marcada sea la correcta.',
    unchecked: 'No se pudo hacer la segunda comprobación. Revisa cada respuesta con cuidado.',
    doubt: 'Revísala con cuidado',
    kinds: { single: 'Opción múltiple', multi: 'Varias respuestas', tf: 'Verdadero o falso' },
    question: 'Pregunta',
    removeQuestion: (n: number) => `Quitar la pregunta ${String(n)}`,
    noQuestions: 'Quitaste todas las preguntas. Elimina el cuestionario o ábrelo otra vez.',
    one: 'Marca la correcta',
    several: 'Marca las correctas',
    right: (n: number) => `Es correcta la opción ${String(n)}`,
    option: (n: number) => `Opción ${String(n)}`,
    yes: 'Verdadero',
    no: 'Falso',
    explanation: 'Explicación',
    approve: 'Está bien, seguir',
    discard: 'Eliminar',
    next: 'Ver el siguiente',
    all: 'Todo revisado',
    draft: 'El curso sigue como borrador. Publícalo cuando quieras que tus alumnos lo vean.',
    changed: 'Publica los cambios cuando quieras que tus alumnos los vean.',
    publish: 'Publicar ahora',
  },
};
