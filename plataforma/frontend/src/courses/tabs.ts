import { navigate, usePath } from '../router';

/** Cada pestaña del curso tiene su dirección: /cursos/{id}/evaluaciones. «Contenido» es la del curso. */
const addresses = {
  practice: 'practicar',
  mocks: 'simulacros',
  evaluations: 'evaluaciones',
  grades: 'calificaciones',
  people: 'participantes',
  announcements: 'anuncios',
  bank: 'banco',
  attendance: 'asistencia',
  day: 'agenda',
  areas: 'avances',
  certificate: 'certificado',
  report: 'informes',
  settings: 'ajustes',
  marks: 'mis-notas',
  classes: 'clases',
  mates: 'companeros',
} as const;

const tabAt = (address: string | undefined) =>
  Object.entries(addresses).find(([, a]) => a === address)?.[0];

/** Lo que sigue al curso en la dirección es una pestaña y no un elemento. */
export const isTab = (address: string | undefined) => tabAt(address) !== undefined;

/** La pestaña de la dirección, y cómo pasar a otra. Una que no existe o no le toca a quien mira abre la primera. */
export function useCourseTab<Tab extends 'content' | keyof typeof addresses>(id: string) {
  const [, , course, address] = usePath().split('/');
  const wanted = (course === id && tabAt(address)) || 'content';
  const go = (tab: Tab, replace = false) =>
    navigate(
      `/cursos/${id}${tab === 'content' ? '' : `/${addresses[tab as keyof typeof addresses]}`}`,
      {
        replace,
      },
    );
  const pick = (tabs: { key: Tab }[]): Tab =>
    (tabs.find(({ key }) => key === wanted) ?? tabs[0])?.key ?? ('content' as Tab);
  return [pick, go] as const;
}
