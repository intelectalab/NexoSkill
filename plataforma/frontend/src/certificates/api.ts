import { request } from '../http';
import type { Scene } from '../questions/board/draft';

export type State = 'VALID' | 'EXPIRED' | 'REVOKED';

export interface Certificate {
  code: string;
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
  | { kind: 'ITEMS'; done: number; total: number }
  | { kind: 'REVIEW'; total: number }
  | { kind: 'GRADE'; grade: string | null; needed: string };

export interface CertificateSettings {
  is_enabled: boolean;
  needs_pass: boolean;
  hours: number | null;
  valid_months: number | null;
  signer_name: string | null;
  signer_role: string | null;
  template_id: string | null;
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
  settings: CertificateSettings;
  /** Con cuánto se aprueba, o null si el curso no tiene nada con nota. */
  pass: string | null;
  issued: (Certificate & { id: string; student_id: string; reason: string | null })[];
  waiting: { student_id: string; name: string; missing: Missing[]; revoked: boolean }[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const certificates = {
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
        issued: (Certificate & { course_id?: string; reason: string | null })[];
        pending: { course_id: string; title: string; missing: Missing[] }[];
      }>
    >('GET', '/learn/certificates', { signal }).then(data),
  course: (id: string, signal: AbortSignal) =>
    request<Data<CourseCertificates>>('GET', `/courses/${id}/certificates`, { signal }).then(data),
  save: (id: string, body: Record<keyof CertificateSettings, string | boolean>) =>
    request<Data<CourseCertificates>>('PUT', `/courses/${id}/certificates`, { body }).then(data),
  revoke: (id: string, reason: string) =>
    request<Data<CourseCertificates>>('POST', `/issued-certificates/${id}/revoke`, {
      body: { reason },
    }).then(data),
  reissue: (id: string) =>
    request<Data<CourseCertificates>>('POST', `/issued-certificates/${id}/reissue`).then(data),
};
