import type { Tone } from '.';

/** Para inicial y primaria. Muy cortas: también se escuchan. */
export const kids: Tone = {
  right: [
    () => '¡Lo lograste!',
    (topic) => `¡Muy bien! Ya sabes más de ${topic}.`,
    () => '¡Sí! Lo pensaste muy bien.',
    () => '¡Eso es! Miraste con atención.',
    () => '¡Genial! Sigue así.',
    (topic) => `¡Qué bien te sale ${topic}!`,
    () => '¡Correcto! Vamos por la otra.',
    () => '¡Bravo! Lo hiciste sin ayuda.',
    () => '¡Muy bien pensado!',
    () => '¡Acertaste! Cada vez es más fácil.',
    () => '¡Sí, sí, sí!',
    () => '¡Buen trabajo!',
  ],
  wrong: [
    () => 'Casi. Mira cómo se hace.',
    () => 'No pasa nada. Mañana la vemos otra vez.',
    () => 'Esta era difícil. Mira la respuesta.',
    () => 'Equivocarse también enseña.',
    () => 'Casi, casi. La próxima sale.',
    () => 'Mira con calma qué pasó.',
    () => 'Lo intentaste, y eso vale mucho.',
    () => 'La guardamos para volver a jugarla.',
    () => 'Uy, por poco. Vamos por la otra.',
    () => 'Mira el ejemplo y sigue.',
    () => 'Todavía no. Ya te va a salir.',
    () => 'Léela otra vez, despacito.',
  ],
  start: (topic, n) => `Hoy jugamos con ${topic}: ${String(n)} preguntas.`,
  easier: 'Vamos con unas más cortitas.',
  reread: 'Mira otra vez el ejemplo de arriba.',
  harder: '¡Te está saliendo muy bien! ¿Probamos algo nuevo?',
};
