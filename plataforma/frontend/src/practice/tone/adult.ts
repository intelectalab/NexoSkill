import type { Tone } from '.';

/** Para educación superior, centros de capacitación y empresas. Sobrias y directas. */
export const adult: Tone = {
  right: [
    () => 'Correcto.',
    (topic) => `Correcto. Aplicaste bien ${topic}.`,
    () => 'Correcto, sin necesidad de la pista.',
    () => 'Respuesta exacta.',
    () => 'Correcto. Identificaste lo que pedía la pregunta.',
    () => 'Bien resuelto.',
    () => 'Correcto. El procedimiento es el adecuado.',
    (topic) => `Correcto. Este punto de ${topic} está claro.`,
    () => 'Correcto. Continúa con la siguiente.',
    () => 'Bien. Suma para dominar el nivel.',
    () => 'Correcto a la primera.',
    () => 'Correcto. El criterio fue el apropiado.',
  ],
  wrong: [
    () => 'Compara tu respuesta con la solución e identifica en qué paso difieren.',
    (topic) => `Conviene repasar este punto de ${topic}.`,
    () => 'Revisa los datos del enunciado antes de seguir.',
    () => 'Incorrecto. La explicación indica el criterio.',
    () => 'Quedó registrada para repasarla mañana.',
    () => 'Ubica el primer paso que cambiarías.',
    () => 'Verifica qué pedía exactamente la pregunta.',
    () => 'Lee la solución e intenta reproducirla sin mirarla.',
    () => 'Este es un error frecuente. Revisa la explicación.',
    () => 'Pasa a tu cuaderno de errores. Sale con dos aciertos.',
    () => 'Revisa el supuesto del que partiste.',
    () => 'Detente en la explicación: el siguiente caso será similar.',
  ],
  start: (topic, n) => `Vas en ${topic}. Hoy: ${String(n)} preguntas`,
  easier: 'Puedes afirmar la base con preguntas más directas.',
  reread: 'Puedes releer la idea y el ejemplo, arriba.',
  harder: 'Tres respuestas correctas seguidas, sin ayuda. Puedes pasar al siguiente nivel.',
};
