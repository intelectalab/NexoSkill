import type { Pending, SolutionKind } from './api';

export interface Solution {
  name: string;
  title: string;
  text: string;
  /** Quién mira este panel. */
  who: string;
  points: string[];
  /** Cifras y avances inventados: el panel dice «Datos de ejemplo». */
  numbers: [string, string][];
  progress: [string, number][];
}

/** Qué se le cuenta a cada tipo de institución. Lo que aún no funciona se dice de otra manera. */
export function solutionFor(kind: SolutionKind, ready: Pending[]): Solution {
  const has = (what: Pending) => ready.includes(what);
  const all: Record<SolutionKind, Solution> = {
    company: {
      name: 'Empresas',
      title: 'Capacitación al día y comprobable',
      text: 'Asigna cursos por área con fecha límite, recuerda lo que falta y muestra el cumplimiento cuando te lo pidan.',
      who: 'Recursos Humanos',
      points: ['Cursos obligatorios con fecha', 'Casos con decisiones', 'Cumplimiento por área'],
      numbers: [
        ['Colaboradores', '312'],
        ['Al día', '84 %'],
        ['Por vencer', '27'],
        ['Certificados', '612'],
      ],
      progress: [
        ['Seguridad en el trabajo', 92],
        ['Atención al cliente', 84],
        ['Bloqueo de energía', 71],
      ],
    },
    higher: {
      name: 'Universidades e institutos',
      title: 'Evaluación rigurosa para carreras técnicas',
      text: 'Circuitos, matrices y ecuaciones que se corrigen solas, con valores distintos para cada estudiante.',
      who: 'Coordinación académica',
      points: [
        'Cada estudiante, otros valores',
        'Acepta respuestas equivalentes',
        has('moodle') ? 'Convive con tu Moodle' : 'Trae tus preguntas de Moodle',
      ],
      numbers: [
        ['Estudiantes', '640'],
        ['Cursos del ciclo', '36'],
        ['Aprueban', '78 %'],
        ['Evaluaciones', '124'],
      ],
      progress: [
        ['Circuitos eléctricos I', 78],
        ['Ecuaciones diferenciales', 69],
        ['Resistencia de materiales', 74],
      ],
    },
    academy: {
      name: 'Academias',
      title: 'Tu academia en línea, con tu marca y tus precios',
      text: has('levels')
        ? 'Tus estudiantes eligen qué aprender y hasta qué nivel. Te pagan a ti, en tu cuenta.'
        : 'Publica tus cursos con tu precio. Tus estudiantes te pagan a ti, en tu cuenta.',
      who: 'Administración',
      points: [
        has('levels') ? 'Autoaprendizaje por niveles' : 'Cursos sueltos o planes por mes',
        'Temas que se abren solos',
        'Simulacros a tu medida',
      ],
      numbers: [
        ['Estudiantes', '352'],
        ['Pagos al día', '91 %'],
        ['Temas dominados', '1,204'],
        ['Simulacros', '18'],
      ],
      progress: [
        ['Álgebra', 81],
        ['Comprensión lectora', 77],
        ['Inglés', 64],
      ],
    },
    center: {
      name: 'Centros de capacitación',
      title: 'Cursos que se venden, se aprueban y se certifican',
      text: 'Publica tu catálogo, inscribe a participantes o a empresas completas y entrega certificados que cualquiera puede comprobar.',
      who: 'Administración',
      points: [
        'Catálogo con tu marca',
        'Inscripción individual o por empresa',
        'Certificado verificable',
      ],
      numbers: [
        ['Participantes', '486'],
        ['Cursos activos', '24'],
        ['Finalización', '82 %'],
        ['Certificados', '398'],
      ],
      progress: [
        ['Seguridad en el trabajo', 88],
        ['Atención al cliente', 83],
        ['Precios e IGV', 72],
      ],
    },
    school: {
      name: 'Colegios',
      title: 'Clases, notas y familias en un solo lugar',
      text: 'El alumno sabe qué entregar, el docente califica en letras o en base 20 y la familia ve cómo va.',
      who: 'Dirección',
      points: [
        'Notas como las usa tu colegio',
        'Portal para la familia',
        'Actividades que se resuelven',
      ],
      numbers: [
        ['Alumnos', '380'],
        ['Cursos', '42'],
        ['Asistencia', '94 %'],
        ['Familias', '351'],
      ],
      progress: [
        ['Matemática 5.° B', 86],
        ['Comunicación 5.° B', 79],
        ['Ciencias', 88],
      ],
    },
    kinder: {
      name: 'Jardines y nidos',
      title: 'Un espacio seguro para aprender jugando',
      text: 'El niño entra tocando dibujos, la maestra asigna juegos y la familia sigue el día a día.',
      who: 'Dirección',
      points: ['Ingreso sin escribir', 'El día, en una agenda', 'Avances por área'],
      numbers: [
        ['Niños', '60'],
        ['Aulas', '4'],
        ['Asistencia', '92 %'],
        ['Familias', '57'],
      ],
      progress: [
        ['Sala Amarilla', 90],
        ['Sala Verde', 85],
        ['Sala Azul', 82],
      ],
    },
  };
  return all[kind];
}
