import type { Imported, ReadyQuestion, Repeated, Trait } from '../api';

/** Un archivo elegido, y lo que se leyó de él. */
export interface Source {
  id: number;
  /** Vacío si se subió antes de salir de la página: entonces está en el servidor. */
  file: File;
  /** Con qué se pide al servidor, si lo leyó él. */
  reading?: string | undefined;
  /** asks: solo la IA puede leerlo, y falta que el docente acepte el costo. */
  state: 'waiting' | 'asks' | 'read' | 'failed' | 'saved';
  result: Imported | null;
  problem: string | null;
  /** Lo que conviene saber de cómo se leyó. */
  notes?: string[];
}

export interface Settings {
  /** Vacío: a las que traiga cada archivo. */
  topic: string;
  /** Vacío: las que no lo traen se quedan sin nivel. */
  level: string;
  /** Quedan listas para usarse. */
  publish: boolean;
  /** Qué se hace con cada categoría nueva: otro nombre, o una que ya está. */
  places: Record<string, { title?: string; topic?: string }>;
  repeated: Repeated | 'ask';
}

/** Cómo se mandan los cambios a las categorías nuevas. */
export const placesOf = ({ places }: Settings) =>
  Object.keys(places).length > 0 ? JSON.stringify(places) : '';

export const MAX_FILES = 50;
export const MAX_BYTES = 20 * 1024 * 1024;
export const ACCEPT = '.docx,.xml,.txt,.xlsx,.csv,.json';
/** Además, si la institución crea con IA. */
export const WITH_AI = '.pdf,.jpg,.jpeg,.png,.webp';
const AI_BYTES = 10 * 1024 * 1024;
export const endsIn = (file: File, ends: string) =>
  ends.split(',').some((end) => file.name.toLowerCase().endsWith(end));
export const fitsAi = (file: File) => file.size <= AI_BYTES;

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
