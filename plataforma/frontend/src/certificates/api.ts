import { request } from '../http';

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
  signer: { name: string; role: string | null } | null;
  qr: string;
}

export type Missing =
  | { kind: 'EMPTY' }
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
}

export interface CourseCertificates {
  settings: CertificateSettings;
  /** Con cuánto se aprueba, o null si el curso no tiene nada con nota. */
  pass: string | null;
  issued: (Certificate & { id: string; student_id: string; reason: string | null })[];
  waiting: { student_id: string; name: string; missing: Missing[]; revoked: boolean }[];
}

type Data<T> = { data: T };
const data = <T>({ data: value }: Data<T>) => value;

export const certificates = {
  verify: (code: string, signal: AbortSignal) =>
    request<Data<PublicCertificate>>('GET', `/certificates/${code}`, { signal }).then(data),
  mine: (signal: AbortSignal) =>
    request<
      Data<{
        issued: (Certificate & { reason: string | null })[];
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
