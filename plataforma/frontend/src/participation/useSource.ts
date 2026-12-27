import { courses } from '../courses/api';
import { useLoad } from '../ui/useLoad';
import type { SharedSettings, VideoSource } from './api';
import { readSource } from './players';

/** De dónde sale el video que se está armando: su enlace, o el archivo subido. Null: todavía no hay. */
export function useSource(courseId: string, video: SharedSettings['VIDEO']): VideoSource | null {
  const file = video.file ?? null;
  const local = file?.url ?? null;
  const [link] = useLoad(
    () => (file && !local ? courses.fileLink(courseId, file.id) : Promise.resolve(null)),
    `${file?.id ?? ''} ${local ?? ''}`,
  );
  if (!file) return readSource(video.url);
  const ref = local ?? link;
  return ref === null ? null : { provider: 'FILE', ref, library: null, hash: null, own: true };
}
