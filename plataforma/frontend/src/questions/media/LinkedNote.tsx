import { useLoad } from '../../ui/useLoad';
import { questions } from '../api';
import { texts } from './texts';

/** Antes de duplicar un curso: lo que está en otro sitio no se copia. Sin nada enlazado, no dice nada. */
export function LinkedNote({ course }: { course: string }) {
  const [links] = useLoad((signal) => questions.linked(course, signal).catch(() => 0), course);
  return links ? <p className="bg-warn-soft rounded-xl p-4">{texts.linked(links)}</p> : null;
}
