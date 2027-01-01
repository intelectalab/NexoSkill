const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;
const minutes = (seconds: number) =>
  seconds < 60 ? plural(seconds, 'segundo', 'segundos') : plural(seconds / 60, 'minuto', 'minutos');

/** La ruleta de palabras y el rompecabezas. */
export const gameTexts = {
  time: 'Tiempo total',
  noTime: 'Sin tiempo',
  timeOf: minutes,
  start: 'Empezar',
  clock: (seconds: number) =>
    `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`,
  clockSaid: (seconds: number) =>
    `Quedan ${plural(Math.floor(seconds / 60), 'minuto', 'minutos')} y ${plural(seconds % 60, 'segundo', 'segundos')}`,
  stop: 'Terminar',
  wheel: {
    label: 'Palabras y pistas',
    hint: 'Una palabra por letra, de 3 a 27. No hace falta llenar el abecedario: las letras sin palabra no salen. Las tildes y las mayúsculas no cuentan como error.',
    word: (n: number) => `Palabra ${String(n)}`,
    how: (n: number) => `Cómo se juega ${String(n)}`,
    first: 'Empieza por su primera letra',
    clue: (n: number) => `Pista ${String(n)}`,
    add: 'Agregar palabra',
    rules: (total: number, seconds: number | null) =>
      `${plural(total, 'letra', 'letras')}${seconds === null ? '' : ` en ${minutes(seconds)}`}. Si no sabes una, toca «Pasapalabra»: vuelve al final.`,
    help: 'Escribe la palabra. Si no la sabes, «Pasapalabra»: vuelve al final.',
    board: 'Letras',
    states: { left: 'falta', now: 'la que toca', right: 'acertada', wrong: 'fallada' },
    of: (letter: string, has: boolean) =>
      has ? `Contiene la ${letter}` : `Empieza por la ${letter}`,
    clueOf: (letter: string) => `Pista de la ${letter}`,
    answer: 'Tu respuesta',
    enye: 'Escribir ñ',
    send: 'Responder',
    pass: 'Pasapalabra',
    right: (word: string) => `¡Bien! ${word}`,
    wrong: (letter: string, word: string) => `La ${letter} era: ${word}`,
    score: 'Marcador',
    hits: 'Aciertos',
    misses: 'Fallos',
    pending: 'Pendientes',
    over: 'Terminó la ruleta',
  },
  puzzle: {
    image: 'Imagen que se arma',
    size: 'Piezas',
    sizes: { 3: '9 piezas (3 × 3)', 4: '16 piezas (4 × 4)', 5: '25 piezas (5 × 5)' },
    show: 'Que el alumno pueda ver la imagen completa como ayuda',
    note: 'Es para practicar y no pone nota: la página necesita la imagen para dibujar las piezas, y quien sabe de computadoras podría encontrarla ahí.',
    rules: (pieces: number, seconds: number | null) =>
      `${String(pieces)} piezas${seconds === null ? '' : ` en ${minutes(seconds)}`}. Arrastra cada pieza a su lugar, o tócala y después toca la casilla.`,
    help: 'Arrastra cada pieza a su lugar, o tócala y después toca la casilla.',
    placeIt: 'Ahora toca la casilla donde va.',
    board: 'Tablero',
    tray: 'Piezas que faltan',
    piece: (n: number) => `Pieza ${String(n)}`,
    slot: (row: number, col: number) => `Fila ${String(row)}, columna ${String(col)}`,
    empty: 'vacía',
    full: 'lista',
    right: '¡Va ahí!',
    wrong: 'Esa pieza no va ahí. Prueba en otra casilla.',
    progress: (n: number, total: number) => `${String(n)} de ${String(total)} piezas`,
    misses: (n: number) => plural(n, 'intento fallido', 'intentos fallidos'),
    see: 'Ver la imagen completa',
    hide: 'Ocultar la imagen',
    over: '¡Armaste la imagen!',
  },
};
