import type { Tone } from '.';

/** Para secundaria y academia. Cercanas, sin imitar su jerga. */
export const young: Tone = {
  right: [
    () => 'Bien: a la primera.',
    (topic) => `Bien. ${topic} ya te va saliendo.`,
    () => 'Correcto. Leíste bien lo que pedía.',
    () => 'Eso es. Elegiste el camino correcto.',
    () => 'Bien resuelto, paso a paso.',
    () => 'Correcto, y sin usar la pista.',
    (topic) => `Buen manejo de ${topic}.`,
    () => 'Así es. Si puedes explicarlo, ya es tuyo.',
    () => 'Bien. Ese tipo de pregunta ya lo conoces.',
    () => 'Correcto. Vamos por la siguiente.',
    () => 'Muy bien: no caíste en la trampa.',
    () => 'Eso. Cada acierto así cuenta para dominar el nivel.',
  ],
  wrong: [
    () => 'Compara tu respuesta con la solución: ¿en qué paso se separan?',
    () => 'Todavía no. La volverás a ver mañana, con la cabeza fresca.',
    (topic) => `Un punto de ${topic} por afinar. Lee la explicación antes de seguir.`,
    () => 'Revisa qué pedía exactamente la pregunta.',
    () => 'Aquí falla mucha gente. Mira por qué.',
    () => 'Busca el primer paso que cambiarías.',
    () => 'No salió, pero ya sabes qué repasar.',
    () => 'Lee la solución y trata de repetirla sin mirar.',
    () => 'Un error visto a tiempo no se repite en el examen.',
    () => 'Revisa los datos: a veces ahí está la diferencia.',
    () => 'Quédate un momento con la explicación. Vale la pena.',
    () => 'Va a tu cuaderno de errores. Con dos aciertos sale.',
  ],
  start: (topic, n) => `Vas en ${topic}. Hoy: ${String(n)} preguntas`,
  easier: 'Unas preguntas más directas ayudan a afirmar la idea.',
  reread: 'Dale otra mirada a la idea y al ejemplo: están arriba.',
  harder: 'Tres seguidas sin ayuda. ¿Pasamos a algo más exigente?',
};
