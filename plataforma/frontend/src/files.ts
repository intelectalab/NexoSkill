import { request } from './http';

export interface FileInfo {
  id: string;
  name: string;
  size: number;
  mime: string;
  status?: 'PENDING' | 'CLEAN' | 'INFECTED';
  /** Null: se puede ver, pero no se ofrece descargarlo. */
  url?: string | null;
  /** Para verlo en el navegador, si es un PDF o una imagen. */
  view?: string;
}

type Data<T> = { data: T };

export const files = {
  /** `question`: el audio de una pregunta, que no es material del curso. */
  upload: (file: File, kind: 'document' | 'audio', question = false) => {
    const body = new FormData();
    body.set('file', file);
    body.set('kind', kind);
    if (question) body.set('for_question', '1');
    return request<Data<FileInfo>>('POST', '/files', { body }).then(({ data }) => data);
  },
  status: (id: string) =>
    request<Data<{ status: FileInfo['status'] }>>('GET', `/files/${id}`).then(
      ({ data }) => data.status,
    ),
};

/** Espera a que el antivirus lo revise. */
export async function scanned(id: string): Promise<FileInfo['status']> {
  let status = await files.status(id);
  for (let wait = 0; status === 'PENDING' && wait < 60; wait++) {
    // Suele tardar menos de un segundo; si el antivirus está ocupado, se espera un poco más cada vez
    await new Promise((resolve) => setTimeout(resolve, Math.min(1000 + wait * 500, 5000)));
    status = await files.status(id);
  }
  return status;
}
