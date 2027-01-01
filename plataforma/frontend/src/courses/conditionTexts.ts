import { when } from '../dates';
import type { Conditions, Draft, Missing } from './api';

const list = (parts: string[], any: boolean) =>
  parts.length < 2
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')}${any ? ' o ' : ' y '}${parts.at(-1) ?? ''}`;

const grade = (min: number | null, max: number | null) =>
  min !== null && max !== null
    ? `entre ${String(min)} y ${String(max)}\u00a0%`
    : min !== null
      ? `${String(min)}\u00a0% o más`
      : `${String(max)}\u00a0% o menos`;

/** «terminar «X» y sacar 70 % o más en «Y»»: lo mismo lo lee quien lo pone y quien lo cumple. */
const say = (one: Missing): string => {
  if (one.kind === 'DONE') return `terminar «${one.item ?? ''}»`;
  if (one.kind === 'GRADE') return `sacar ${grade(one.min, one.max)} en «${one.item ?? ''}»`;
  if (one.kind === 'FROM') return `llegar el ${when(one.at ?? '')}`;
  return `ser de la sección ${one.group ?? 'indicada'}`;
};

export const conditionTexts = {
  title: 'Condiciones para abrirse',
  hint: 'Terminar otra actividad, sacar una nota, una fecha o ser de una sección.',
  add: 'Agregar condición',
  remove: (n: number) => `Quitar la condición ${String(n)}`,
  number: (n: number) => `Condición ${String(n)}`,
  kind: 'Qué se pide',
  kinds: {
    DONE: 'Terminar otra',
    GRADE: 'Sacar una nota',
    FROM: 'Una fecha',
    GROUP: 'Una sección',
  },
  item: 'Actividad',
  chooseItem: 'Elige una actividad',
  min: 'Desde (%)',
  max: 'Hasta (%), opcional',
  at: 'Fecha y hora',
  group: 'Sección',
  chooseGroup: 'Elige una sección',
  join: 'Se abre cuando se cumplen',
  joins: { ALL: 'Todas', ANY: 'Cualquiera de ellas' },
  ofSection: (title: string) => `Condiciones de «${title}»`,
  sectionDetail: 'Hasta cumplirlas, el alumno ve el módulo cerrado y lee qué le falta.',
  /** En un curso que se cobra por módulos: qué pago abre este. */
  pay: {
    title: 'Estar pagado',
    label: 'Qué pago lo abre',
    hint: 'El alumno tiene que haberlo pagado, además de cumplir las otras condiciones. Los montos se cambian en «Venta y pagos».',
    first: 'Pago inicial',
    part: (n: number) => `Cuota ${String(n)}`,
    free: 'Sin costo',
    none: 'Sin cuota asignada',
    freeDetail: 'Queda abierto para todos los matriculados. El número de cuotas no cambia.',
    line: (part: number) =>
      `Estar pagado · ${part === 0 ? 'Pago inicial' : `Cuota ${String(part)}`}`,
    freeLine: 'Sin costo: abierto para los matriculados',
    noneLine: 'Sin cuota asignada: elige qué pago lo abre',
    empty: (n: number) =>
      `La cuota ${String(n)} no abriría ningún módulo. Asígnale antes otro módulo, o quita esa cuota en «Venta y pagos».`,
    paid: (n: number, free: boolean) =>
      `${n === 1 ? '1 persona ya pagó' : `${String(n)} personas ya pagaron`} este módulo. ${free ? 'Al dejarlo sin costo se abre para todos; los pagos ya hechos no se devuelven.' : 'El cambio vale para las ventas nuevas: lo ya vendido no cambia.'}`,
  },
  save: 'Guardar',
  cancel: 'Cancelar',
  /** Lo que ve el alumno. */
  opens: ({ any, missing }: { any: boolean; missing: Missing[] }) =>
    `Se abre al ${list(missing.map(say), any)}`,
  /** Lo que se pide además de pagar. */
  also: ({ any, missing }: { any: boolean; missing: Missing[] }) =>
    `Además hay que ${list(missing.map(say), any)}.`,
  /** Lo mismo en el curso de quien enseña. */
  summary: (
    set: Conditions,
    titles: Record<string, string>,
    groups: Record<string, string>,
  ): string =>
    `Se abre al ${list(
      set.list.map((one) =>
        say({
          kind: one.kind,
          item: one.item ? (titles[one.item] ?? null) : null,
          min: one.min ?? null,
          max: one.max ?? null,
          at: one.at ?? null,
          group: one.group ? (groups[one.group] ?? null) : null,
        }),
      ),
      set.join === 'ANY',
    )}`,
};

/** Los nombres con que se dicen las condiciones de un curso: sus actividades y sus secciones. */
export const namesIn = (course: Pick<Draft, 'sections' | 'groups'>) => ({
  titles: Object.fromEntries(course.sections.flatMap((s) => s.items).map((i) => [i.id, i.title])),
  groups: Object.fromEntries((course.groups ?? []).map((g) => [g.id, g.name])),
});
