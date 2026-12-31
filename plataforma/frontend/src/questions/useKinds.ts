import { useLoad } from '../ui/useLoad';
import { questions } from './api';

/** Mientras no llega, o si falla, nada se bloquea: quien decide al guardar es el servidor. */
const none = { sheet: null, locked: {} };

/** Lo que el servidor sabe de cada tipo: si cabe en Excel y si lo trae el plan. Se pide cada vez que se abre. */
export function useKinds(): { sheet: string[] | null; locked: Partial<Record<string, string>> } {
  const [found] = useLoad((signal) => questions.kinds(signal), '');
  return found ?? none;
}
