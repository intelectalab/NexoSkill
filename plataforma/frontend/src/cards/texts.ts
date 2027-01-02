import type { Reading } from './api';

export const SCAN_PATH = '/escanear';

export const texts = {
  print: {
    title: 'Carnés',
    detail: 'Cada alumno tiene el suyo, con un código para marcar su asistencia al llegar.',
    who: '¿De quiénes?',
    choose: 'Elige una sección o un curso',
    groups: 'Secciones',
    courses: 'Cursos',
    byHand: 'Elegir alumnos uno por uno',
    search: 'Buscar alumnos',
    add: 'Agregar',
    remove: (name: string) => `Quitar a ${name}`,
    make: 'Ver los carnés',
    empty: 'Todavía no hay alumnos ahí.',
    print: 'Imprimir',
    printDetail:
      'Salen nueve en cada hoja A4, del tamaño de una tarjeta de banco. Recorta por la línea de puntos.',
    loading: (n: number, total: number) =>
      `Preparando los carnés: ${String(n)} de ${String(total)}…`,
    ready: (n: number) => (n === 1 ? 'Un carné listo.' : `${String(n)} carnés listos.`),
    qr: (name: string) => `Código QR de ${name}`,
    code: 'Código',
    none: 'Anulado',
    another: 'Hacer otro',
    before: (code: string, until: string) => `El anterior, ${code}, sirve hasta el ${until}.`,
    change: 'Cambiar o anular',
    changeOf: (name: string) => `Carné de ${name}`,
    changeDetail: 'La asistencia que ya marcó no se borra.',
    lost: 'Lo perdió: hacer otro',
    lostDetail: 'El que tiene deja de servir ahora mismo.',
    worn: 'Está gastado: hacer otro',
    wornDetail: 'El que tiene sirve 7 días más, mientras le entregas el nuevo.',
    revoke: 'Solo anularlo',
    revokeDetail: 'Deja de servir ahora y no se hace otro.',
    revokeBefore: 'Anular el anterior',
    revokeBeforeDetail: 'El nuevo sigue sirviendo.',
  },
  scan: {
    title: 'Escanear carnés',
    detail: 'Marca la asistencia de quien llega. No hace falta elegir el curso.',
    button: 'Escanear carnés',
    camera: 'Lo que ve la cámara',
    ask: 'Acerca un carné a la cámara. Después, el siguiente: no hay que tocar nada.',
    phone:
      'Este equipo no lee códigos desde aquí. En un iPhone, abre la cámara, apunta al carné y toca el enlace que sale. También puedes escribir el código.',
    blocked:
      'No pudimos abrir la cámara. Dale permiso en tu navegador, o escribe el código que está debajo del QR.',
    other: 'Ese código no es de un carné.',
    label: 'Código del carné',
    hint: 'Son 8 letras y números, debajo del QR.',
    mark: 'Marcar',
    results: {
      PRESENT: 'Llegó',
      LATE: 'Tarde',
      ALREADY: 'Ya estaba marcado',
      NO: 'No se marcó',
    } satisfies Record<Reading['result'], string>,
    forgot: '¿Olvidó su carné?',
    forgotDetail:
      'Abre su curso, entra a «Asistencia» y márcalo a mano en la lista de hoy. Si lo perdió, la administración le hace otro en «Carnés».',
  },
};

/** «K7MP 3QRT»: en dos partes se copia sin perderse. */
export const inTwo = (code: string) => code.replace(/(.{4})(?=.)/g, '$1 ');
