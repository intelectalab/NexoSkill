import { createContext, useContext } from 'react';

import type { Me } from './institution/api';
import type { Level } from './theme/palette';

/** Lo que una institución puede apagar. Apagarlo solo deja de mostrarlo. */
export const FEATURES = [
  'path',
  'practice',
  'rewards',
  'mocks',
  'grades',
  'certificates',
  'families',
  'timetable',
  'campuses',
  'sales',
  'training',
] as const;
export type Feature = (typeof FEATURES)[number];

/** Las partes del inicio del alumno. */
export const BLOCKS = ['next', 'practice', 'today', 'soon', 'news', 'shop', 'training'] as const;
export type Block = (typeof BLOCKS)[number];

export const WORDS = ['student', 'students', 'teacher', 'teachers', 'course', 'courses'] as const;
export type Word = (typeof WORDS)[number];

/** Con qué palabras, qué opciones y qué inicio trabaja una institución. */
export interface Template {
  words: Record<Word, string>;
  off: Feature[];
  home: Block[];
  /** Cambió algo de lo que trae su tipo. */
  custom: boolean;
  /** De qué tipo es. Lo pone la aplicación al entrar: decide el menú y el panel. */
  level?: Level;
  /** Su nombre y su logo, para lo que lleva los dos. También los pone la aplicación. */
  place?: { name: string; logo: string | null };
  /** Quien ingresó. También lo pone la aplicación. */
  me?: Pick<Me, 'id' | 'email' | 'role'>;
  /** Es la cuenta personal de un docente. */
  personal?: boolean;
  /** Quien mira entró con un apodo, por el enlace de su docente. */
  guest?: boolean;
  /** Quien mira es de NexoSkill: ayuda a distancia y no cambia nada. */
  visiting?: boolean;
  /** Lo que su plan no trae: a quien administra se le explica en cada pantalla. */
  beyond?: Feature[];
  /** Se puede crear con IA. */
  ai?: boolean;
}

export const PLAIN: Template = {
  words: {
    student: 'alumno',
    students: 'alumnos',
    teacher: 'docente',
    teachers: 'docentes',
    course: 'curso',
    courses: 'cursos',
  },
  off: ['sales', 'training'],
  home: ['next', 'practice', 'today', 'soon', 'news'],
  custom: false,
};

/** A quién se le cobra cada mes según el tipo de institución; null, a nadie. Igual que en el servidor. */
export const monthlyPayer = (level: Level): 'FAMILY' | 'STUDENT' | null =>
  ['KINDER', 'PRIMARY', 'SCHOOL'].includes(level)
    ? 'FAMILY'
    : ['HIGHER', 'CENTER'].includes(level)
      ? 'STUDENT'
      : null;

const upper = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/** Cambia «alumno», «docente» y «curso» por las palabras de la institución. Solo para menús y títulos. */
export function say({ words }: Template, text: string): string {
  return text.replace(/\b(alumno|docente|curso)(s?)\b/gi, (found, base: string, plural: string) => {
    const key = { alumno: 'student', docente: 'teacher', curso: 'course' }[base.toLowerCase()];
    const word = words[`${key ?? ''}${plural ? 's' : ''}` as Word];
    return /^[A-Z]/.test(found) ? upper(word) : word;
  });
}

export const TemplateContext = createContext<Template>(PLAIN);

export function useSay(): (text: string) => string {
  const template = useContext(TemplateContext);
  return (text) => say(template, text);
}

export const uses = (template: Template, feature: Feature) => !template.off.includes(feature);

export function useFeature(feature: Feature): boolean {
  return uses(useContext(TemplateContext), feature);
}
