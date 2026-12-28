import type { Level } from '../theme/palette';

export type MaterialKind =
  'LESSON' | 'STORY' | 'WORKSHEET' | 'GUIDE' | 'CASE' | 'PLAN' | 'QUESTIONS';

const KINDER: MaterialKind[] = ['STORY', 'WORKSHEET', 'LESSON', 'PLAN'];
const SCHOOL: MaterialKind[] = ['LESSON', 'STORY', 'WORKSHEET', 'GUIDE', 'PLAN', 'QUESTIONS'];
const REST: MaterialKind[] = ['LESSON', 'GUIDE', 'WORKSHEET', 'CASE', 'PLAN', 'QUESTIONS'];

/** Qué se ofrece según el tipo de institución, en ese orden. */
export const materialsOf: Record<Level, MaterialKind[]> = {
  KINDER,
  PRIMARY: SCHOOL,
  SCHOOL,
  HIGHER: ['GUIDE', 'LESSON', 'CASE', 'WORKSHEET', 'QUESTIONS'],
  ACADEMY: REST,
  CENTER: REST,
  COMPANY: ['CASE', 'LESSON', 'GUIDE', 'QUESTIONS'],
};

const SCHOOL_READERS = ['Primaria, 1.° a 3.°', 'Primaria, 4.° a 6.°', 'Secundaria'];
const ANY_READERS = ['Nivel básico', 'Nivel intermedio', 'Nivel avanzado'];
export const readersOf: Record<Level, string[]> = {
  KINDER: ['3 años', '4 años', '5 años'],
  PRIMARY: SCHOOL_READERS,
  SCHOOL: SCHOOL_READERS,
  HIGHER: ['Primeros ciclos', 'Ciclos intermedios', 'Últimos ciclos'],
  ACADEMY: ANY_READERS,
  CENTER: ANY_READERS,
  COMPANY: ['Personal nuevo', 'Personal con experiencia', 'Jefes y supervisores'],
};

export interface MaterialDraft {
  title: string;
  text: string;
  /** El dibujo que lo acompaña, en el jardín. */
  drawing?: string | null;
}
export interface MaterialOrder {
  kind: MaterialKind;
  topic: string;
  reader: string;
  length: 'SHORT' | 'MEDIUM' | 'LONG';
  /** Lo que pegó el docente: si está, sale solo de ahí. */
  source: string;
}

/** Los ejemplos que se ven sin gastar créditos. */
export const examples: Record<Exclude<MaterialKind, 'QUESTIONS'>, MaterialDraft> = {
  STORY: {
    drawing: 'flower',
    title: 'La semilla que tenía sueño',
    text: 'Una semilla dormía bajo la tierra.\n\nCayó la lluvia. «Despierta», le dijo.\n\nSalió el sol. «Ven a jugar», le dijo.\n\nLa semilla estiró un brazo verde. ¡Ya era una planta!\n\n## Para conversar\n\n- ¿Quién despertó a la semilla?\n- ¿Qué necesita una planta para crecer?',
  },
  LESSON: {
    drawing: 'rain',
    title: 'El ciclo del agua',
    text: '## Qué vas a aprender\n\nPor qué el agua que bebes hoy pudo ser nube la semana pasada.\n\n## La idea\n\nEl sol calienta el agua del mar y de los ríos. Una parte sube como vapor. Arriba hace frío y el vapor forma nubes. Cuando las gotas pesan mucho, caen como lluvia.\n\n## Un ejemplo\n\nTapa una taza con agua caliente. Al rato verás gotas debajo de la tapa: es lo mismo que pasa en una nube.\n\n## Para comprobar\n\n- ¿Qué hace que el agua suba?\n- ¿Por qué se forman las nubes?',
  },
  WORKSHEET: {
    drawing: 'pencil',
    title: 'Ficha: sumas hasta 20',
    text: 'Resuelve y comprueba al final.\n\n- 7 + 5 =\n- 9 + 6 =\n- 8 + 8 =\n- Ana tiene 12 stickers y le regalan 4. ¿Cuántos tiene ahora?\n\n## Respuestas\n\n- 12\n- 15\n- 16\n- 16',
  },
  GUIDE: {
    title: 'Guía: ley de Ohm',
    text: '## En una línea\n\nLa corriente es el voltaje dividido entre la resistencia: `I = V / R`.\n\n## Ideas clave\n\n- Más voltaje, más corriente.\n- Más resistencia, menos corriente.\n- Las unidades son voltios, ohmios y amperios.\n\n## Pregúntate\n\n- Si duplicas la resistencia, ¿qué pasa con la corriente?\n- ¿Qué corriente pasa con 12 V y 4 Ω?',
  },
  CASE: {
    title: 'Caso: el tablero sin etiqueta',
    text: 'Un operario encuentra un tablero eléctrico abierto y sin etiqueta de bloqueo. Su compañero dice que «ya está apagado».\n\n## Decide\n\n- ¿Qué debería hacer antes de tocarlo?\n- ¿A quién debe avisar?\n- ¿Qué riesgo corre si confía en lo que le dijeron?\n\n## Orientación para el instructor\n\nNadie trabaja sobre un equipo que no ha comprobado y bloqueado por sí mismo.',
  },
  PLAN: {
    title: 'Sesión: contar hasta cinco',
    text: '## Propósito\n\nQue cada niño cuente hasta cinco objetos señalándolos.\n\n## Inicio, 10 minutos\n\nCanten una canción con los dedos de la mano.\n\n## Desarrollo, 20 minutos\n\n- Reparte cinco tapas a cada niño.\n- Pide que las cuente en voz alta.\n- Quita una y pregunta cuántas quedan.\n\n## Cierre, 10 minutos\n\nCada niño muestra cuántas tapas guardó.\n\n## Materiales\n\n- Tapas de colores\n- Una caja',
  },
};
