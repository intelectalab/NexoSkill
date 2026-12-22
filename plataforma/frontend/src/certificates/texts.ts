import { day } from '../dates';
import type { Missing } from './api';

export const texts = {
  states: { VALID: 'Vigente', EXPIRED: 'Venció', REVOKED: 'Anulado' },
  missing: (m: Missing) => {
    switch (m.kind) {
      case 'EMPTY':
        return 'El curso todavía no tiene actividades obligatorias.';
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
  mine: {
    title: 'Mis certificados',
    empty: 'Todavía no tienes certificados. Aparecen aquí cuando terminas un curso que los da.',
    pending: 'En camino',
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
    valid: 'Este certificado es auténtico y está vigente.',
    expired: (iso: string) => `Este certificado es auténtico, pero venció el ${day(iso)}.`,
    revoked: (iso: string) => `Este certificado está anulado desde el ${day(iso)}. Ya no vale.`,
    gives: 'Certifica que',
    finished: 'terminó el curso',
    grade: (g: string) => `Nota final: ${g}`,
    hours: (n: number) => (n === 1 ? '1 hora' : `${String(n)} horas`),
    on: (iso: string) => day(iso),
    until: (iso: string) => `Vale hasta el ${day(iso)}`,
    check: 'Comprueba este certificado',
    code: 'Código',
    qr: 'Código QR que lleva a esta página',
    print: 'Descargar o imprimir',
    printHint: 'Para guardarlo, elige «Guardar como PDF» en la ventana que se abre.',
    back: 'Volver',
    void: 'ANULADO',
  },
  course: {
    enable: 'Dar un certificado a quien termine el curso',
    enableHint: 'Se entrega solo, una vez por alumno, al terminar todo lo obligatorio.',
    pass: (p: string) => `Además, pedir nota aprobatoria: ${p} o más`,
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
