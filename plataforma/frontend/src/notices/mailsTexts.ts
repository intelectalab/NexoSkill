export const texts = {
  title: 'Correos automáticos',
  detail:
    'Se envían solos. Llevan el logo y el color de tu institución. Cambia el texto o apaga los que no uses.',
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
    greeting:
      'Los datos se cambian solos en cada correo. Antes del mensaje va «Hola» y su nombre, y al final un botón para entrar.',
    usual: 'Volver al texto original',
    save: 'Guardar',
    cancel: 'Cancelar',
  },
  attendance: {
    title: 'Asistencia: avisos a la familia',
    detail:
      'Como mucho uno de cada uno por hijo y por día, aunque tenga varios cursos. Llegan dentro de la plataforma y por correo. Cada familiar los apaga, hijo por hijo, en su página «Asistencia».',
    arrival: 'Cuando el alumno marca: que llegó y a qué hora',
    arrivalHint: 'Con la primera marca del día.',
    absence: 'Cuando la lista cierra y no marcó: que no registró asistencia hoy',
    absenceHint:
      'Espera a que se cierre la lista. Si nadie marcó en ella, o si ya llegó a otra clase ese día, no se avisa.',
    saved: 'Guardado.',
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
  preview: {
    title: 'Así llega',
    detail: 'Con datos de muestra. Quien no vea las imágenes lee su descripción.',
    subject: 'Asunto:',
    loading: 'Armando la muestra…',
  },
  test: {
    send: 'Enviarme una prueba',
    sent: (email: string) => `Va en camino a ${email}.`,
  },
};
