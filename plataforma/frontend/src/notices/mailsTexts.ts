export const texts = {
  title: 'Correos automáticos',
  detail: 'Se envían solos. Cambia el texto o apaga los que no uses.',
  note: 'Apagar un correo no quita el aviso dentro de la plataforma. El de bienvenida lleva el enlace para crear la contraseña: va siempre encendido.',
  search: 'Buscar',
  none: 'No hay ningún correo así.',
  excel: 'Excel',
  file: 'correos_automaticos.csv',
  columns: { name: 'Correo', when: 'Cuándo', subject: 'Asunto', state: 'Estado', body: 'Mensaje' },
  on: 'Encendido',
  off: 'Apagado',
  see: 'Ver',
  edit: 'Editar',
  pause: 'Pausar',
  start: 'Activar',
  always: 'No se apaga',
  form: {
    title: (name: string) => `Correo «${name}»`,
    subject: 'Asunto',
    body: 'Mensaje',
    use: (names: string[]) => {
      const all = names.map((n) => `{${n}}`);
      const last = all.pop() ?? '';
      return `Puedes usar ${all.length > 0 ? `${all.join(', ')} y ` : ''}${last}.`;
    },
    greeting: 'Antes del mensaje va «Hola» y su nombre, y al final un botón para entrar.',
    usual: 'Volver al texto original',
    save: 'Guardar',
    cancel: 'Cancelar',
  },
  reminders: {
    title: 'Recordatorios',
    detail:
      'Dicen qué es, cuándo se cierra y cuánto falta. A quien ya entregó no se le recuerda nada.',
    due: 'Recordar a los alumnos lo que está por cerrar',
    moments: '¿Cuándo?',
    hours: {
      168: '7 días antes',
      72: '3 días antes',
      48: '2 días antes',
      24: '1 día antes',
    } as Record<number, string>,
    urgent:
      'Además, dos horas antes le avisamos dentro de la plataforma a quien empezó y no envió.',
    path: 'A los 7 días sin entrar a un curso a su ritmo, decirle con qué seguir. Una sola vez',
    teacher: 'Al docente: cuántos faltan un día antes de un cierre, y cómo salió después',
    week: 'Al docente, los lunes: qué tiene por calificar y qué alumnos necesitan atención',
    save: 'Guardar',
    saved: 'Guardado.',
  },
  sample: {
    nombre: 'Camila',
    curso: 'Circuitos eléctricos I',
    actividad: 'Problemas resueltos',
    fecha: '15 de marzo',
    cuando: 'se cierra mañana a las 23:59',
    detalle:
      'Es de Circuitos eléctricos I, tiene 10 preguntas y todavía no lo empiezas. A tu grupo le toma unos 40 minutos.',
  } as Record<string, string>,
  preview: {
    title: 'Así llega',
    to: 'Para Camila',
    hello: 'Hola, Camila:',
    button: 'Verlo en la plataforma',
    password: 'Elegir mi contraseña',
    close: 'Cerrar',
  },
};
