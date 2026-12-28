import type { Plan } from './api';

export interface Row {
  name: string;
  /** Por plan: si lo incluye, o la cantidad como se lee. */
  cells: (boolean | string)[];
}

/**
 * La tabla que compara los planes sale de lo mismo que se escribió en cada uno, una cosa por línea:
 * «Todo lo de Inicial» suma lo de ese plan, y «Hasta 150 alumnos» se compara por su número.
 */
export function comparePlans(plans: Plan[]): Row[] {
  const rows = new Map<string, Row>();
  const put = (key: string, name: string, plan: number, cell: boolean | string) => {
    const row = rows.get(key) ?? { name, cells: plans.map(() => false) };
    row.cells[plan] = cell;
    rows.set(key, row);
  };
  plans.forEach((plan, i) => {
    const lines = (plan.text ?? '').split('\n').flatMap((line) => line.trim() || []);
    const base = lines.map((line) => /^todo lo del?\s+(.+?)\.?$/i.exec(line)?.[1]).find(Boolean);
    const from = plans.findIndex((other) => other.title.toLowerCase() === base?.toLowerCase());
    if (from >= 0 && from !== i)
      rows.forEach((row) => {
        row.cells[i] = row.cells[from] ?? false;
      });
    for (const line of lines) {
      if (/^todo lo del?\s/i.test(line)) continue;
      const [, upTo = '', amount, what] =
        /^(hasta\s+)?(\d[\d.,]*)\s+(.+)$/i.exec(line) ?? ([] as string[]);
      // Los de una prueba se dan una vez y los de un plan, cada mes: es la misma fila
      const ai = /^(créditos de IA)( al mes)?$/i.exec(what ?? '');
      if (amount && ai)
        put('créditos de ia', 'Créditos de IA', i, `${amount}${ai[2] ?? ', una vez'}`);
      else if (amount && what)
        put(what.toLowerCase(), what.charAt(0).toUpperCase() + what.slice(1), i, upTo + amount);
      else put(line.toLowerCase(), line, i, true);
    }
  });
  return [...rows.values()];
}
