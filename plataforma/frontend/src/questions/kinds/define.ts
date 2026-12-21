import type { LucideIcon } from 'lucide-react';
import type { ComponentType } from 'react';

/**
 * Un tipo de actividad en pantalla: su formulario, cómo se responde y cómo se muestra la solución.
 * C, lo que escribe el docente · P, lo que recibe el alumno · R, lo que responde · S, la solución.
 * Su otra mitad, que corrige, está en app/Modules/Questions/Domain/Kinds.
 */
export interface KindView<C, P, R, S> {
  name: string;
  detail: string;
  icon: LucideIcon;
  /** Para empezar en blanco. */
  empty: C;
  /** Para probarlo sin escribir nada, y como punto de partida. */
  sample: { stem: string; hint: string; explanation: string; content: C };
  /** Qué escribir en la pregunta, si en este tipo no es evidente. */
  stemHint?: string;
  Form: ComponentType<{ value: C; onChange: (next: C) => void; errors: Record<string, string> }>;
  Answer: ComponentType<{
    prompt: P;
    value: R | null;
    onChange: (next: R) => void;
    disabled: boolean;
    discarded: string[];
  }>;
  /** Con qué respuesta empieza. Sin esto, vacía. */
  start?: (prompt: P) => R;
  ready: (prompt: P, value: R) => boolean;
  Solution: ComponentType<{ prompt: P; solution: S }>;
}

export type AnyKind = KindView<unknown, unknown, unknown, unknown>;

/**
 * Los datos llegan del servidor, que ya comprobó que son de este tipo. Aquí se olvida cuál es,
 * para guardarlos todos en una lista: es el único lugar donde se hace.
 */
export const define = <C, P, R, S>(kind: KindView<C, P, R, S>) => kind as unknown as AnyKind;

export interface Chip {
  id: string;
  text: string;
}

/** Cambia una fila de una lista sin tocar las demás. */
export const replaceAt = <T>(list: T[], at: number, next: T) =>
  list.map((row, i) => (i === at ? next : row));
export const removeAt = <T>(list: T[], at: number) => list.filter((_, i) => i !== at);
export const textOf = (chips: Chip[], id: string | undefined) =>
  chips.find((c) => c.id === id)?.text ?? '';
