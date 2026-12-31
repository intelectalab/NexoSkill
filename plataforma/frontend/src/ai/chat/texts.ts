import { credits } from '../texts';

export const texts = {
  student: {
    open: 'Pregúntale a la IA',
    title: 'Pregúntale a la IA',
    about:
      'Te ayuda con lo que hay en este curso y te da pistas, no las respuestas. No escribas datos personales.',
    placeholder: 'Por ejemplo: no entiendo la lección 2',
    left: (n: number) =>
      n === 1 ? 'Te queda 1 mensaje este mes.' : `Te quedan ${String(n)} mensajes este mes.`,
    none: (limit: number) => `Ya usaste tus ${String(limit)} ayudas con IA de este mes.`,
    told: 'Avisamos a una persona de tu institución para que te acompañe.',
  },
  staff: {
    open: 'Preguntarle a la IA',
    title: 'Pregúntale a la IA sobre tu curso',
    about:
      'Pregunta por el contenido o por cómo va el grupo, o pide preguntas de un tema. No escribas datos personales de tus alumnos.',
    placeholder: 'Por ejemplo: ¿en qué va peor el grupo?',
    cost: (n: number) => `Cada respuesta usa ${credits(n)}, o la cuenta de IA de tu institución.`,
    closed: 'La IA no está disponible por ahora.',
    prepare: (n: number, topic: string) => `Preparar ${String(n)} preguntas de «${topic}»`,
    saved: (n: number) =>
      n === 1
        ? 'Se guardó 1 pregunta en el banco.'
        : `Se guardaron ${String(n)} preguntas en el banco.`,
  },
  label: 'Tu mensaje',
  send: 'Enviar',
  you: 'Tú',
  ai: 'IA',
  writing: 'Escribiendo…',
  empty: 'Escribe tu primera pregunta.',
  again: 'Empezar de nuevo',
  kept: 'La conversación solo la ves tú y se borra sola en unas horas.',
  failed: 'No se pudo contestar. Escríbelo otra vez.',
};

export const limitTexts = {
  title: 'Límites de la IA',
  back: 'Volver a Inteligencia artificial',
  about: 'Lo que la IA de tus alumnos no toca, y a quién se avisa si uno puede estar en problemas.',
  honest:
    'Es una red para lo evidente, no una garantía: no detecta lo que se escribe de otra forma y puede bloquear algo que sí es del curso. Lo que de verdad protege es que haya una persona atenta.',
  words: {
    title: 'Palabras y temas que no se tocan',
    all: 'En todos los cursos',
    hint: 'Una por línea. Se busca la palabra entera, sin mirar tildes ni mayúsculas: escribe también el plural. Lo bloqueado no gasta ayudas ni créditos.',
    some: 'Si una palabra es tema de un curso, como «muerte celular» en Biología, prohíbela solo donde no corresponde.',
    add: 'Agregar para un curso o una categoría',
    where: 'Dónde',
    pick: 'Elige',
    courses: 'Cursos',
    categories: 'Categorías',
    there: 'Palabras y temas',
    remove: 'Quitar',
  },
  rules: {
    title: 'Reglas adicionales para la IA de tus alumnos',
    hint: 'Se suman a las de siempre y no pueden quitarlas: no da respuestas y solo habla del curso.',
    placeholder: 'Por ejemplo: usa ejemplos de enfermería.',
  },
  risk: {
    title: 'Si un alumno puede estar en problemas',
    about:
      'La IA no contesta: sale tu mensaje y se avisa a quien elijas, con quién, dónde y cuándo. No se guarda ni se envía lo que escribió.',
    support: 'Mensaje de apoyo',
    supportHint: 'Invita a hablar con un adulto de confianza y, en una emergencia, a pedir ayuda.',
    to: 'A quién se avisa',
    toHint: 'Sin nadie marcado, a la administración.',
    phrases: 'Frases que encienden el aviso',
    phrasesHint: 'Una por línea.',
  },
  save: 'Guardar',
  saved: 'Guardado.',
  alerts: {
    title: 'Avisos de riesgo',
    none: 'No hay avisos.',
    about: 'Habla con la persona cuanto antes.',
    course: (name: string) => `Curso «${name}»`,
    told: (names: string[]) => (names.length === 0 ? '' : `Se avisó a ${names.join(', ')}.`),
  },
  chat: {
    title: 'Conversar con la IA en su curso',
    about: 'Un chat dentro de cada curso. Gasta de las mismas ayudas del mes.',
    on: 'Chat encendido',
    off: 'Chat apagado',
    more: 'Palabras prohibidas, reglas y avisos de riesgo',
  },
};
