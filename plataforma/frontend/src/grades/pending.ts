import type { Pending } from './api';

export const nameOf = (p: { first_name: string; last_name: string } | null) =>
  p === null ? '' : `${p.first_name} ${p.last_name}`;
export const pathOf = (p: Pending) =>
  p.kind === 'FORUM'
    ? `/cursos/${p.course.id}/${p.item_id}/calificar/${p.id.split('/')[1] ?? ''}`
    : `/por-calificar/${p.kind === 'TASK' ? 'tarea' : 'respuestas'}/${p.id}`;
