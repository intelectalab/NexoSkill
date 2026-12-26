import type { Adjusted } from '../theme/brand';
import type { Areas, Corners, Edition } from '../theme/look';
import type { Viewer } from './SitePreview';

export const texts = {
  title: 'Marca',
  detail:
    'El logo, los colores y la letra de tu aula. Mira cómo queda antes de guardar: nadie lo ve hasta entonces.',
  bring: 'Trae tus estilos',
  paste: 'Pega los colores de tu manual de marca o el CSS de tu página',
  pasteExample: '#0b5fb3, #0a2a4d, #5fd0c5',
  apply: 'Aplicar estos estilos',
  nothing: 'No encontramos colores. Pega códigos como #0b5fb3.',
  applied: (what: string[]) => `Aplicado: ${what.join(', ')}. Falta guardar.`,
  parts: { colors: 'colores', font: (name: string) => `letra ${name}`, corners: 'bordes' },
  fromLogo: 'Tomar colores del logo',
  byHand: 'Ajusta a mano',
  color: ['Botones', 'Color principal'],
  frame: ['Barra', 'Fondo del menú'],
  accent: ['Acento', 'Lo que resalta'],
  code: (name: string) => `Código de ${name}`,
  badCode: 'Usa un código como #0b5fb3',
  edition: 'Aspecto del aula',
  editions: {
    FORMAL: ['Formal', 'Sobrio. Universidades, institutos y centros.'],
    COMPACT: ['Formal compacto', 'Recto y directo. Empresas.'],
    SCHOOL: ['Escolar', 'Claro y cercano. Colegios y academias.'],
  } satisfies Record<Edition, [string, string]>,
  children: 'Los niños ven su propia pantalla, con dibujos y voz. Aquí cambias la de los adultos.',
  menu: 'Menú',
  font: 'Letra',
  corners: 'Bordes',
  cornerNames: { SQUARE: 'Rectos', SOFT: 'Suaves', ROUND: 'Redondos' } satisfies Record<
    Corners,
    string
  >,
  areas: 'Color de los cursos sin portada',
  areaNames: {
    VARIED: ['Variados', 'Cada curso, un color distinto.'],
    BRAND: ['De tu marca', 'Todos en tonos de tu color.'],
  } satisfies Record<Areas, [string, string]>,
  locked:
    'Tu plan no incluye marca propia: tu aula se ve con el diseño de su tipo. Puedes cambiar el logo, los textos del ingreso y los datos de contacto. Para tenerla, escribe al equipo de NexoSkill.',
  toEntrance: 'Textos del ingreso',
  toDetails: 'Datos de contacto',
  preview: 'Así se ve',
  viewers: { student: 'Ver como alumno', teacher: 'Ver como docente' } satisfies Record<
    Viewer,
    string
  >,
  schemes: { light: 'De día', dark: 'De noche' },
  readable: 'Los textos y botones se leen bien con estos colores.',
  adjusted: (n: number) =>
    n === 1
      ? 'Ajustamos un color para que se lea bien'
      : `Ajustamos ${String(n)} colores para que se lean bien`,
  why: {
    color: 'Los enlaces y títulos van un poco más oscuros.',
    frame: 'Se oscureció para que el texto blanco se lea.',
    accent: 'Se aclaró para que el texto oscuro se lea.',
  } satisfies Record<Adjusted['part'], string>,
  initial: 'Volver al diseño inicial',
  initialDone: 'Este es el diseño inicial de tu tipo de institución. Falta guardar.',
  save: 'Guardar marca',
  pending: 'Tienes cambios sin guardar.',
  saved: 'Listo. Todas las personas verán el cambio al volver a abrir la página.',
};
