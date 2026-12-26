import { useEffect } from 'react';

import { mocks } from '../mocks/api';
import { navigate } from '../router';
import type { Role } from './api';

/**
 * Practicar, Simulacros y Retos tenían su propia dirección. Ahora son del curso o de «Mi ruta», y las antiguas
 * siguen sirviendo: están en avisos, correos y favoritos. Null: esa dirección no se movió.
 */
export function movedTo(path: string, role: Role): string | null {
  const [, first = '', second = '', third = ''] = path.split('/');
  if (path === '/ventas/pagina' && role === 'COORDINATOR') return '/pagina-publica';
  if (role !== 'STUDENT') return first === 'simulacros' ? '/cursos' : null;
  if (first === 'retos') return `/mi-ruta${path}`;
  if (first !== 'practicar') return null;
  if (second === '') return '/mi-ruta/temas';
  if (second === 'errores') return `/mi-ruta/errores${third && `/${third}`}`;
  return second === 'historial' ? '/mi-ruta/historial' : `/mi-ruta/sesion/${second}`;
}

/** Un simulacro del alumno es ahora de un curso: se busca cuál antes de abrirlo. */
export function OldMocks({ attempt }: { attempt: string | undefined }) {
  useEffect(() => {
    const go = (to: string) => navigate(to, { replace: true });
    const find = async () => {
      if (attempt) {
        const { mock } = await mocks.attempt(attempt);
        return `/cursos/${mock.course_id}/simulacros/${attempt}`;
      }
      const [first, ...others] = new Set((await mocks.mine(null)).map((m) => m.course_id));
      return first && others.length === 0 ? `/cursos/${first}/simulacros` : '/cursos';
    };
    find().then(go, () => go('/cursos'));
  }, [attempt]);
  return null;
}
