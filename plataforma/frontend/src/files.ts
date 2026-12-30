import { ApiError, asApiError, request } from './http';
import { megabytes, tooBig } from './limits';
import { follow, forget, nameOf } from './transfers';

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
  /** El texto de un Word, para leerlo en la página. */
  read?: string;
}

type Data<T> = { data: T };

export type UploadKind = 'document' | 'audio' | 'video';

export const files = {
  /** `use`: el audio de una pregunta o la guía de una tarea no son material del curso. */
  upload: (file: File, kind: UploadKind, use?: 'question' | 'task'): Promise<FileInfo> => {
    const problem = tooBig(file, megabytes[kind]);
    if (problem) return Promise.reject(new ApiError(422, 'TOO_BIG', problem));
    const body = new FormData();
    body.set('file', file);
    body.set('kind', kind);
    if (use) body.set(`for_${use}`, '1');
    return request<Data<FileInfo>>('POST', '/files', { body }).then(({ data }) => data);
  },
  status: (id: string) =>
    request<Data<{ status: FileInfo['status'] }>>('GET', `/files/${id}`).then(
      ({ data }) => data.status,
    ),
};

/** El archivo ya está en el servidor: si se corta la conexión, solo hay que volver a preguntar. */
const asked = (id: string) =>
  files.status(id).catch((e: unknown) => {
    if (asApiError(e).status === 0) return 'PENDING' as const;
    throw e;
  });

/** Espera a que el antivirus lo revise. */
export async function scanned(id: string): Promise<FileInfo['status']> {
  const name = nameOf(id);
  const shown = name === undefined ? null : follow(name, { phase: 'scanning', percent: 100 });
  try {
    let status = await asked(id);
    for (let wait = 0; status === 'PENDING' && wait < 60; wait++) {
      // Suele tardar menos de un segundo; si el antivirus está ocupado, se espera un poco más cada vez
      await new Promise((resolve) => setTimeout(resolve, Math.min(1000 + wait * 500, 5000)));
      status = await asked(id);
    }
    return status;
  } finally {
    shown?.done();
    forget(id);
  }
}
