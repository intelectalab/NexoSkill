import { day } from '../dates';
import type { Certificate, Missing } from './api';

export const texts = {
  states: { VALID: 'Vigente', EXPIRED: 'Venció', REVOKED: 'Anulado' },
  missing: (m: Missing) => {
    switch (m.kind) {
      case 'EMPTY':
        return 'El curso todavía no tiene actividades obligatorias.';
      case 'PAYMENT':
        return 'Completar los pagos del curso.';
      case 'ITEMS':
        return `Terminar las ${String(m.total)} actividades obligatorias: ${String(m.done)} de ${String(m.total)}.`;
      case 'REVIEW':
        return m.total === 1
          ? 'Falta que el docente califique 1 entrega.'
          : `Falta que el docente califique ${String(m.total)} entregas.`;
      case 'GRADE':
        return m.grade === null
          ? `Llegar a ${m.needed}: todavía no hay nota.`
          : `Llegar a ${m.needed}: va en ${m.grade}, con lo que falta entregar en cero.`;
    }
  },
  verdict: (c: Certificate) =>
    c.state === 'VALID'
      ? 'Este certificado es auténtico y está vigente.'
      : c.state === 'EXPIRED'
        ? `Este certificado es auténtico, pero venció el ${day(c.expires_at ?? '')}.`
        : `Este certificado está anulado desde el ${day(c.revoked_at ?? '')}. Ya no vale.`,
  admin: {
    title: 'Certificados',
    check: 'Comprobar un código',
    designs: 'Plantillas',
    another: 'Nueva plantilla',
    design: 'Plantilla',
    fields: {
      name: 'Nombre interno',
      title: 'Título',
      body: 'Texto',
      hours: 'Horas',
      color: 'Color',
      signer_name: 'Quién firma',
      signer_role: 'Cargo',
    },
    nameHint: 'Para reconocerla. No sale en el certificado.',
    used: (courses: string[]) =>
      `Se entrega al terminar los cursos que la usan: ${courses.join(', ')}.`,
    unused: 'Todavía ningún curso la entrega. Se elige en cada curso, en «Certificado».',
    free: {
      title: 'Hoja libre',
      start: 'Diseñar a mi gusto',
      startHint: 'Mueve cada cosa, agrega dibujos, fotos y formas, o parte de otra plantilla.',
      stop: 'Volver al diseño de siempre',
      data: 'Textos y datos',
      fields: {
        title: 'Título',
        grants: 'Quién lo otorga',
        student: 'Nombre de la persona',
        body: 'Texto antes del curso',
        course: 'Nombre del curso',
        facts: 'Horas, fecha y nota',
        signer: 'Quién firma',
        role: 'Cargo de quien firma',
        logo: 'Logo',
        qr: 'Código QR',
        code: 'Código escrito',
      },
    },
    keeps: 'Los certificados que ya diste no cambian.',
    sample: { student: 'Nombre del alumno', course: 'Nombre del curso' },
    save: 'Guardar',
    create: 'Crear plantilla',
    saved: 'Guardada.',
    remove: 'Quitar',
    removeTitle: (name: string) => `Quitar la plantilla «${name}»`,
    removeDetail: 'Ningún curso la entrega. Los certificados que se dieron con ella siguen igual.',
    issued: 'Emitidos',
    none: 'Cuando alguien termine un curso, su certificado aparecerá aquí.',
    search: 'Buscar por persona, curso o código',
    count: (n: number) =>
      n === 0
        ? 'No hay ninguno así.'
        : n === 1
          ? '1 certificado'
          : `${n.toLocaleString('es-PE')} certificados`,
    columns: {
      code: 'Código',
      person: 'Persona',
      course: 'Curso',
      date: 'Fecha',
      state: 'Anular',
    },
    pages: 'Páginas de certificados',
    previous: 'Anterior',
    next: 'Siguiente',
    page: (n: number, of: number) => `Página ${String(n)} de ${String(of)}`,
    checkTitle: 'Comprobar un certificado',
    checkDetail: 'Cualquiera puede hacerlo desde el enlace o el QR del certificado, sin cuenta.',
    checkIt: 'Comprobar',
    close: 'Cerrar',
    notFound: 'Ningún certificado tiene ese código.',
    belongs: (who: string, course: string, on: string) => `${who}, curso «${course}», ${on}.`,
  },
  mine: {
    title: 'Mis certificados',
    empty: 'Todavía no tienes certificados. Aparecen aquí cuando terminas un curso que los da.',
    pending: 'En camino',
    notGiven: 'Este curso no entrega certificado.',
    see: 'Ver certificado',
    given: (iso: string) => `Lo recibiste el ${day(iso)}`,
    reason: (r: string) => `Motivo: ${r}`,
    ready: 'Ya cumples todo. Aparecerá aquí en un momento.',
  },
  page: {
    title: 'Certificado',
    checking: 'Comprobando el certificado…',
    missing: 'No encontramos este certificado',
    missingDetail:
      'Revisa que el código esté bien escrito. Tiene 12 letras y números, como ABCD-EFGH-JKMN.',
    grants: (institution: string) => `${institution} otorga el presente a`,
    finished: 'por completar satisfactoriamente el curso',
    grade: (g: string) => `Nota final: ${g}`,
    hours: (n: number) => (n === 1 ? '1 hora' : `${String(n)} horas`),
    until: (iso: string) => `Vale hasta el ${day(iso)}`,
    code: 'Código',
    qr: 'Código QR que lleva a esta página',
    print: 'Descargar o imprimir',
    printHint: 'Para guardarlo, elige «Guardar como PDF» en la ventana que se abre.',
    back: 'Volver',
    void: 'ANULADO',
  },
  course: {
    first: 'Certificado',
    which: 'Certificados del curso',
    shows: 'Cuál muestra esta actividad',
    other: 'Otro',
    addOther: 'Agregar otro certificado',
    name: 'Cómo se llama',
    nameHint: 'Para distinguirlos. Por ejemplo: Participación o Aprobación.',
    drop: 'Quitar este certificado',
    ownTemplate: (name: string) => `De este curso: ${name}`,
    newTemplate: 'Diseñar uno solo para este curso',
    editTemplate: 'Cambiar el diseño de este curso',
    saveNested: 'Guardar el certificado',
    gives: 'Se entrega al terminar',
    nothing: 'Este curso no entrega',
    template: (name: string) => `Plantilla: ${name}`,
    fromTemplate: (value: string) => `Vacío: ${value}, como en la plantilla.`,
    enableHint: 'Se entrega solo, una vez por alumno, al terminar todo lo obligatorio.',
    pass: 'Además, pedir una nota',
    passGrade: 'Desde qué nota',
    passEmpty: (p: string) => `Vacío: ${p}, con lo que se aprueba el curso.`,
    passHint: 'Lo que no entregó cuenta como cero.',
    noGrades: 'Este curso no tiene nada con nota: basta con terminarlo.',
    hours: 'Horas del curso',
    months: 'Meses que vale',
    optional: 'Puedes dejarlo vacío.',
    monthsHint: 'Vacío: no vence.',
    signer: 'Quién firma',
    role: 'Cargo de quien firma',
    save: 'Guardar',
    saved: 'Guardado. Quien ya cumple lo recibe ahora.',
    savedOff: 'Guardado. Este curso no da certificado.',
    note: 'Un certificado ya dado no cambia aunque cambies el curso.',
    issued: (n: number) => (n === 1 ? '1 certificado' : `${String(n)} certificados`),
    noneIssued: 'Todavía nadie recibió su certificado.',
    waiting: (n: number) => (n === 1 ? 'A 1 alumno le falta' : `A ${String(n)} alumnos les falta`),
    noneWaiting: 'Todos los alumnos del curso ya tienen el suyo.',
    revoke: 'Anular',
    revokeTitle: (name: string) => `Anular el certificado de ${name}`,
    revokeDetail:
      'No se borra: quien lo busque verá que está anulado. El alumno recibe un aviso con el motivo.',
    reason: 'Motivo',
    reissue: 'Darle otro',
    revokedBefore: 'Se le anuló uno.',
    readyAgain: 'Cumple todo.',
  },
  cancel: 'Cancelar',
};
