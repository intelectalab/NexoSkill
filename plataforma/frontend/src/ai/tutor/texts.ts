export const texts = {
  EXPLAIN: 'Explícamelo de otra forma',
  START: '¿Por dónde empiezo?',
  WEAK: 'Resumen de lo que llevo flojo',
  left: (n: number) =>
    n === 1
      ? 'Te queda 1 ayuda con IA este mes.'
      : `Te quedan ${String(n)} ayudas con IA este mes.`,
  none: (limit: number) => `Ya usaste tus ${String(limit)} ayudas con IA de este mes.`,
  exam: 'Tienes un examen o simulacro abierto. Termínalo para usar la ayuda con IA.',
  writing: 'Escribiendo… Tarda menos de un minuto.',
  /** Siempre junto a lo que escribió. */
  warning: 'Lo escribió una IA y puede equivocarse. Si algo no cuadra, pregúntale a tu docente.',
  again: 'Pedir otra',
  failed: 'No se pudo escribir la ayuda. Intenta otra vez.',
};
