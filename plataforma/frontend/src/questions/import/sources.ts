import type { Imported, ReadyQuestion, Repeated, Trait } from '../api';

/** Un archivo elegido, y lo que se leyó de él. */
export interface Source {
  id: number;
  file: File;
  state: 'waiting' | 'read' | 'failed' | 'saved';
  result: Imported | null;
  problem: string | null;
}

export interface Settings {
  topic: string;
  /** Vacío: se elige al revisar. */
  level: string;
  repeated: Repeated | 'ask';
}

export const MAX_FILES = 50;
export const MAX_BYTES = 20 * 1024 * 1024;
export const ACCEPT = '.docx,.xml,.txt,.xlsx,.csv';

/** Cada pregunta se nombra con su archivo y su número. */
export const keyOf = (source: Source, number: number) => `${String(source.id)}:${String(number)}`;
export const numbersOf = (source: Source, chosen: ReadonlySet<string>) =>
  [...chosen].flatMap((key) => {
    const [id, number] = key.split(':');
    return id === String(source.id) ? [Number(number)] : [];
  });

export interface Listed {
  key: string;
  source: Source;
  question: ReadyQuestion;
}

/** Las listas de todos los archivos. La misma en dos cuenta como repetida. */
export function gather(sources: Source[], keepAll: boolean) {
  const seen = new Set<string>();
  const ready: Listed[] = [];
  let repeated = 0;
  for (const source of sources) {
    if (source.state === 'saved') continue;
    repeated += source.result?.repeats.length ?? 0;
    for (const question of source.result?.ready ?? []) {
      if (seen.has(question.print) && !keepAll) {
        repeated++;
        continue;
      }
      seen.add(question.print);
      ready.push({ key: keyOf(source, question.number), source, question });
    }
  }
  return { ready, repeated };
}

export const withTrait = (list: Listed[], trait: Trait) =>
  list.filter((x) => x.question.traits.includes(trait));
