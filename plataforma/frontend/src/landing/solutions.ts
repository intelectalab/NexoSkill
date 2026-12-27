import type { Entry, Pending, SolutionKind } from './api';
import type { MovieName } from './tour/movies';

export interface Solution {
  name: string;
  title: string;
  text: string;
  /** Quién mira este panel. */
  who: string;
  /** Lo principal, en tres ideas. */
  blocks: [title: string, text: string][];
  includes: string[];
  /** De dónde salen sus alumnos. */
  arrival: [title: string, text: string];
  movie: MovieName;
  questions: Entry[];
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
      blocks: [
        [
          'Cursos obligatorios con fecha',
          'Asignas por área o a toda la empresa. Cada colaborador ve qué le falta y hasta cuándo.',
        ],
        [
          'Casos con decisiones',
          'El colaborador elige qué haría y ve la consecuencia, antes de que ocurra en el trabajo.',
        ],
        [
          'Cumplimiento por área',
          'Quién está al día, quién no y desde cuándo. Se descarga para Excel.',
        ],
      ],
      includes: [
        has('scorm') ? 'Paquetes SCORM 1.2 y 2004' : 'Videos con preguntas',
        'Certificados con vencimiento y código',
        'Recordatorios automáticos',
        'Reportes por área',
        'Evaluaciones con tiempo e intentos',
        'Clases por Zoom, Meet o Teams',
      ],
      arrival: [
        'Asigna',
        'La empresa asigna cursos por área, con fecha límite y vigencia. El colaborador ve qué le toca y descarga su certificado.',
      ],
      movie: 'badge',
      questions: [
        ...(has('scorm')
          ? [
              {
                title: '¿Puedo usar los cursos que ya compré?',
                text: 'Sí, si son paquetes SCORM. Se suben tal como están y el avance queda registrado.',
              },
            ]
          : []),
        {
          title: '¿Cómo entran los colaboradores?',
          text: 'Desde la dirección de tu empresa, con su código o su correo. No pasan por esta página.',
        },
      ],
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
      blocks: [
        [
          'Cada estudiante, otros valores',
          'Escribes el problema una vez. El sistema calcula la respuesta de cada versión.',
        ],
        [
          'Acepta respuestas equivalentes',
          'Una fórmula vale aunque esté escrita de otra manera, y las unidades también se revisan.',
        ],
        has('moodle')
          ? [
              'Convive con tu Moodle',
              'Trabaja como campus completo o conectado a Moodle 5.2 o superior.',
            ]
          : [
              'Trae tus preguntas de Moodle',
              'Importas el banco que ya tienes y sigues desde ahí, sin escribirlo otra vez.',
            ],
      ],
      includes: [
        'Matrícula por ciclo y sección',
        'Exámenes con tiempo, intentos y azar',
        'Editor de fórmulas y circuitos',
        'Pesos, sustitutorio y promedio',
        'Autorrepaso en cinco niveles',
        'Notas en Excel',
      ],
      arrival: [
        'Matricula',
        has('moodle')
          ? 'La institución matricula por ciclo y sección, o trae la matrícula desde su Moodle. Los cursos no se venden.'
          : 'La institución matricula por ciclo y sección, uno por uno o con una lista. Los cursos no se venden.',
      ],
      movie: 'exam',
      questions: [
        {
          title: '¿Cuántos pueden rendir a la vez?',
          text: 'Depende del plan. Cuéntanos cuántos son y te decimos cuál te sirve.',
        },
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
      blocks: [
        has('levels')
          ? [
              'Autoaprendizaje por niveles',
              'El estudiante sigue la ruta que propones o elige un curso básico, intermedio o avanzado.',
            ]
          : [
              'Cursos sueltos o planes por mes',
              'El estudiante compra un curso, un paquete o un plan mensual. Tú pones los precios.',
            ],
        [
          'Temas que se abren solos',
          has('topics')
            ? 'Cada tema se abre al aprobar el anterior o al pagarlo. Tú decides cuál es gratis.'
            : 'Cada tema se abre al terminar el anterior, en el orden que tú decides.',
        ],
        [
          'Simulacros a tu medida',
          'Eliges áreas, tiempo y puntaje a favor y en contra. Cada persona recibe otras preguntas.',
        ],
      ],
      includes: [
        'Página pública con tus cursos',
        'Pago con tarjeta, Yape o transferencia',
        'Cupones y cuotas',
        ...(has('invoices') ? ['Boletas y facturas'] : ['Rutas de cursos']),
        has('levels') ? 'Avance por tema y nivel' : 'Avance por tema',
        'Certificados con código',
      ],
      arrival: [
        'Vende',
        'La academia vende a sus estudiantes. Cada uno elige sus cursos o un plan, paga a la academia y aprende a su ritmo.',
      ],
      movie: 'topics',
      questions: [
        {
          title: '¿NexoSkill cobra comisión por mis ventas?',
          text: 'No. El dinero entra a la cuenta de tu academia. Tú pagas a NexoSkill tu plan.',
        },
        {
          title: '¿Puedo inscribir a mano a quien pagó en efectivo?',
          text: 'Sí. Creas al estudiante, registras el pago y le das acceso.',
        },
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
      blocks: [
        [
          'Catálogo con tu marca',
          'Precios, horas y temario de cada curso, y paquetes a un solo precio.',
        ],
        [
          'Inscripción individual o por empresa',
          'El participante compra, o tú inscribes a todo un equipo con una lista.',
        ],
        ['Certificado verificable', 'Cada uno lleva un código que se comprueba sin cuenta.'],
      ],
      includes: [
        'Ventas, cuotas y cupones',
        ...(has('invoices') ? ['Boletas y facturas'] : ['Ventas a empresas']),
        has('scorm') ? 'SCORM, videos y casos' : 'Videos y casos',
        'Asistencia a clases en vivo',
        'Plantillas de certificado',
        'Seguimiento de interesados',
      ],
      arrival: [
        'Vende',
        'El centro vende cada curso, o un paquete. También puede inscribir a los trabajadores de una empresa cliente.',
      ],
      movie: 'topics',
      questions: [
        {
          title: '¿El certificado se puede falsificar?',
          text: 'Cada uno tiene un código único. Al escribirlo, se ve a quién y cuándo se emitió.',
        },
        {
          title: '¿Puedo inscribir a los trabajadores de una empresa?',
          text: 'Sí. Registras a la empresa, sumas a sus trabajadores con una lista y ellos entran a sus cursos.',
        },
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
      blocks: [
        [
          'Notas como las usa tu colegio',
          'En letras, base 10 o base 20, con el peso que defina cada docente.',
        ],
        [
          'Portal para la familia',
          'Notas, asistencia, tareas y comunicados con confirmación de lectura.',
        ],
        [
          'Actividades que se resuelven',
          'Arrastrar, medir, escuchar y ordenar, no solo leer un PDF.',
        ],
      ],
      includes: [
        'Matrícula por grado y sección',
        'Horario de cada docente',
        'Tareas con archivos y fotos',
        'Asistencia',
        'Mensajes con las familias',
        'Pensiones mensuales',
      ],
      arrival: [
        'Matricula',
        'El colegio matricula por grado y sección. El alumno entra con su código y la familia ve notas, asistencia y comunicados.',
      ],
      movie: 'course',
      questions: [
        {
          title: '¿Los alumnos necesitan correo?',
          text: 'No. Pueden entrar con su código de alumno.',
        },
        {
          title: '¿Puedo cobrar la pensión aquí?',
          text: 'Sí, es opcional. Se cobra cada mes a la familia y el dinero entra a la cuenta del colegio.',
        },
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
      blocks: [
        ['Ingreso sin escribir', 'El niño toca su animalito y dos dibujos. Todo se escucha.'],
        ['El día, en una agenda', 'Qué comió, cómo durmió y cómo estuvo, enviado a la familia.'],
        ['Avances por área', 'En inicio, en proceso o logrado. Sin notas ni comparaciones.'],
      ],
      includes: [
        'Juegos para 3 a 8 años',
        has('playtime') ? 'Límite de tiempo diario' : 'Voz y botones grandes',
        'Sin anuncios, chat ni enlaces',
        'Comunicados con confirmación',
        'Asistencia por aula',
        'Mensajes con la maestra',
      ],
      arrival: [
        'Matricula',
        'El jardín matricula a cada niño en su aula. El niño entra tocando su animalito y la familia sigue su avance.',
      ],
      movie: 'water',
      questions: [
        {
          title: '¿Los niños ven precios o publicidad?',
          text: 'Nunca. Tampoco hay chat ni enlaces a otros sitios.',
        },
        {
          title: '¿Hace falta una tableta por niño?',
          text: 'No. Pueden compartir un equipo del aula: cada uno entra con su dibujo.',
        },
      ],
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
