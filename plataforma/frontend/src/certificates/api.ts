import { request } from '../http';
import type { ShownScale } from '../grades/api';
import type { Scene } from '../questions/board/draft';

export type State = 'VALID' | 'EXPIRED' | 'REVOKED';

export interface Certificate {
  code: string;
  /** El título del papel: distingue dos del mismo curso. */
  heading?: string | null;
  student: string;
  title: string;
  grade: string | null;
  issued_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  state: State;
}

/** Lo que ve cualquiera con el código. */
export interface PublicCertificate extends Certificate {
  institution: string;
  hours: number | null;
  /** Cómo se veía el día que se dio. Null: antes de que hubiera plantillas. */
  heading: string | null;
  body: string | null;
  color: string | null;
  /** La hoja libre. Null: el diseño de siempre. */
  layout?: Scene | null;
  signer: { name: string; role: string | null } | null;
  qr: string;
}

export type Missing =
  | { kind: 'EMPTY' }
  /** Se vendió por módulos y faltan pagos. */
  | { kind: 'PAYMENT' }
  /** Se entrega ese día. */
  | { kind: 'DATE'; on: string }
  | { kind: 'ITEMS'; done: number; total: number }
  | { kind: 'REVIEW'; total: number }
  | { kind: 'GRADE'; grade: string | null; needed: string };

/** Para quién es: todos, un papel en el curso o una sección. */
export type Audience = 'ALL' | 'STUDENTS' | 'STAFF' | 'GROUP';
/** Al terminar el curso, en una fecha o a mano. */
export type Delivery = 'FINISH' | 'DATE' | 'HAND';

export interface CertificateSettings {
  id: string;
  /** Para distinguirlos: «Participación», «Aprobación». */
  name: string;
  /** Cuántos se dieron: con alguno, ya no se elimina. */
  given: number;
  is_enabled: boolean;
  needs_pass: boolean;
  /** Su propia nota mínima, como se escribe en la escala del curso. Null: la de aprobar. */
  pass_grade: string | null;
  hours: number | null;
  valid_months: number | null;
  signer_name: string | null;
  signer_role: string | null;
  template_id: string | null;
  audience?: Audience;
  /** Con GROUP. Null: esa sección ya no existe. */
  group_id?: string | null;
  delivery?: Delivery;
  /** Con DATE: «2026-12-21». */
  give_on?: string | null;
  /** Por qué no le llega a nadie: su sección no está en el curso, o la fecha ya había pasado al copiarlo. */
  problem?: 'GROUP' | 'DATE' | null;
}

/** Un diseño de certificado de la institución. */
export interface Design {
  id: string;
  name: string;
  title: string;
  body: string;
  color: string;
  hours: number | null;
  signer_name: string | null;
  signer_role: string | null;
  layout?: Scene | null;
  /** Es de un solo curso. */
  own?: boolean;
  /** Los cursos que lo entregan. */
  courses: string[];
}
export type DesignInput = Record<
  'name' | 'title' | 'body' | 'color' | 'hours' | 'signer_name' | 'signer_role',
  string
> & { layout: Scene | null };

export interface IssuedPage {
  data: (Certificate & { id: string; reason: string | null })[];
  meta: { total: number; page: number; pages: number };
}

export interface CourseCertificates {
  title: string;
  templates: Design[];
  /** Los que da el curso, en su orden. Ninguno: no entrega. */
  gives: CertificateSettings[];
  /** Con cuánto se aprueba, o null si el curso no tiene nada con nota. */
  pass: string | null;
  scale: ShownScale;
  /** Las secciones del curso. */
  groups?: { id: string; name: string }[];
  issued: (Certificate & {
    id: string;
    student_id: string;
    setting?: string | null;
    reason: string | null;
  })[];
  waiting: {
    setting?: string;
    student_id: string;
    name: string;
    missing: Missing[];
    revoked: boolean;
  }[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const certificates = {
  /** Una plantilla que solo se ofrece en ese curso. */
  saveOwn: (course: string, id: string | null, body: DesignInput) =>
    request<Data<Design[]> & { id: string }>(
      id === null ? 'POST' : 'PUT',
      `/courses/${course}/certificate-templates${id === null ? '' : `/${id}`}`,
      { body },
    ),
  removeOwn: (course: string, id: string) =>
    request<Data<Design[]>>('DELETE', `/courses/${course}/certificate-templates/${id}`).then(data),
  designs: (signal: AbortSignal) =>
    request<Data<Design[]>>('GET', '/certificate-templates', { signal }).then(data),
  /** Null: una nueva. */
  saveDesign: (id: string | null, body: DesignInput) =>
    request<Data<Design[]> & { id: string }>(
      id === null ? 'POST' : 'PUT',
      `/certificate-templates${id === null ? '' : `/${id}`}`,
      { body },
    ),
  removeDesign: (id: string) =>
    request<Data<Design[]>>('DELETE', `/certificate-templates/${id}`).then(data),
  issued: (q: string, page: number, signal: AbortSignal) =>
    request<IssuedPage>(
      'GET',
      `/issued-certificates?${new URLSearchParams({ q, page: String(page) }).toString()}`,
      { signal },
    ),
  verify: (code: string, signal: AbortSignal) =>
    request<Data<PublicCertificate>>('GET', `/certificates/${code}`, { signal }).then(data),
  mine: (signal: AbortSignal) =>
    request<
      Data<{
        issued: (Certificate & {
          course_id?: string;
          setting?: string | null;
          reason: string | null;
        })[];
        pending: {
          course_id: string;
          setting?: string;
          name?: string | null;
          title: string;
          missing: Missing[];
        }[];
      }>
    >('GET', '/learn/certificates', { signal }).then(data),
  course: (id: string, signal: AbortSignal) =>
    request<Data<CourseCertificates>>('GET', `/courses/${id}/certificates`, { signal }).then(data),
  /** Null: otro más. */
  save: (
    id: string,
    setting: string | null,
    body: Record<Exclude<keyof CertificateSettings, 'id' | 'given' | 'problem'>, string | boolean>,
  ) =>
    request<Data<CourseCertificates>>(
      setting === null ? 'POST' : 'PUT',
      `/courses/${id}/certificates${setting === null ? '' : `/${setting}`}`,
      { body },
    ).then(data),
  /** Entre dos secciones con el suyo, quien está en las dos recibe el que va antes. */
  putFirst: (id: string, setting: string) =>
    request<Data<CourseCertificates>>('PUT', `/courses/${id}/certificates/${setting}/first`).then(
      data,
    ),
  /** Lo entrega quien lleva el curso, sin esperar a que terminen. */
  give: (id: string, setting: string, people: string[]) =>
    request<Data<CourseCertificates>>('POST', `/courses/${id}/certificates/${setting}/give`, {
      body: { people },
    }).then(data),
  drop: (id: string, setting: string) =>
    request<Data<CourseCertificates>>('DELETE', `/courses/${id}/certificates/${setting}`).then(
      data,
    ),
  revoke: (id: string, reason: string) =>
    request<Data<CourseCertificates>>('POST', `/issued-certificates/${id}/revoke`, {
      body: { reason },
    }).then(data),
  reissue: (id: string) =>
    request<Data<CourseCertificates>>('POST', `/issued-certificates/${id}/reissue`).then(data),
};
