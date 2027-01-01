import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';

import { type Clue, isEmpty, type Media } from '../media/clue';
import type { Stage } from '../stage';

/**
 * Un tipo de actividad en pantalla: su formulario, cómo se responde y cómo se muestra la solución.
 * C, lo que escribe el docente · P, lo que recibe el alumno · R, lo que responde · S, la solución.
 * Su otra mitad, que corrige, está en app/Modules/Questions/Domain/Kinds.
 */
export interface KindView<C, P, R, S, B = never> {
  name: string;
  detail: string;
  icon: LucideIcon;
  /** Para empezar en blanco. */
  empty: C;
  /** Para probarlo sin escribir nada, y como punto de partida. */
  sample: { stem: string; hint: string; explanation: string; content: C };
  /** Qué escribir en la pregunta, si en este tipo no es evidente. */
  stemHint?: string;
  Form: ComponentType<{
    value: C;
    onChange: (next: C) => void;
    errors: Record<string, string>;
    /** Propone qué escribir en la pregunta, y su pista y explicación. No cambia lo que el docente ya escribió. */
    onStem?: (stem: string, about?: { hint: string; explanation: string }) => void;
  }>;
  Answer: ComponentType<{
    prompt: P;
    value: R | null;
    onChange: (next: R) => void;
    disabled: boolean;
    discarded: string[];
    /** Qué decirle en cada etapa o inciso, cuando la pregunta ya se cerró. */
    notes?: Record<string, string> | undefined;
  }>;
  /** Con qué respuesta empieza. Sin esto, vacía. */
  start?: (prompt: P) => R;
  ready: (prompt: P, value: R) => boolean;
  /** Último paso antes de enviar, como subir una grabación. */
  prepare?: (value: R, stage: Stage) => Promise<unknown>;
  /** Sin esto, no hay una respuesta que mostrar. */
  Solution?: ComponentType<{ prompt: P; solution: S }>;
  /** Lo que se muestra al cerrar la pregunta, acierte o no. */
  Extra?: ComponentType<{ solution: S }>;
  /** Suena al colocar cada pieza y al terminar, si el docente no lo apagó. */
  sounds?: true;
  /** La califica el docente: no hay segundo intento ni pista. */
  byTeacher?: boolean;
  /** Un juego: se responde jugada por jugada, y el tablero lo lleva el servidor. */
  Play?: ComponentType<{
    prompt: P;
    board: B;
    /** Las jugadas que llegan mientras otra está en camino se ignoran. */
    onMove: (move: object) => void;
    closed: boolean;
  }>;
}

export type AnyKind = KindView<unknown, unknown, unknown, unknown, unknown>;

/**
 * Los datos llegan del servidor, que ya comprobó que son de este tipo. Aquí se olvida cuál es,
 * para guardarlos todos en una lista: es el único lugar donde se hace.
 */
export const define = <C, P, R, S>(kind: KindView<C, P, R, S>) => kind as unknown as AnyKind;

/** Un juego no se responde de una vez: solo tiene tablero. */
export const defineGame = <C, P, S, B>(
  game: Omit<KindView<C, P, never, S, B>, 'Answer' | 'ready' | 'Play'> &
    Required<Pick<KindView<C, P, never, S, B>, 'Play'>>,
) => ({ ...game, Answer: () => null, ready: () => false }) as unknown as AnyKind;

export interface Chip {
  id: string;
  text: string;
  media?: Media;
}

/** Cómo se guarda una ficha: la de puro texto, sola, como siempre. */
export type Written = string | { text: string; media?: Media };
export const clueOf = (one: Written | undefined): Clue =>
  typeof one === 'object' ? one : { text: one ?? '' };
export const writtenOf = (clue: Clue): Written =>
  isEmpty(clue.media) ? clue.text : { text: clue.text, media: clue.media as Media };

/** Cambia una fila de una lista sin tocar las demás. */
export const replaceAt = <T>(list: T[], at: number, next: T) =>
  list.map((row, i) => (i === at ? next : row));
export const removeAt = <T>(list: T[], at: number) => list.filter((_, i) => i !== at);
export const textOf = (chips: Chip[], id: string | undefined) =>
  chips.find((c) => c.id === id)?.text ?? '';
/** Los errores de una parte del formulario, con los nombres que ella conoce. */
export const under = (errors: Record<string, string>, prefix: string) =>
  Object.fromEntries(
    Object.entries(errors)
      .filter(([name]) => name.startsWith(prefix))
      .map(([name, message]) => [name.slice(prefix.length), message]),
  );
export const numberOrEmpty = (text: string) => (text === '' ? '' : Number(text));
