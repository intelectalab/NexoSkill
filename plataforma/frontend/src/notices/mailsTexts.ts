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
  sample: {
    nombre: 'Camila',
    curso: 'Circuitos eléctricos I',
    actividad: 'Problemas resueltos',
    fecha: '15 de marzo',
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
