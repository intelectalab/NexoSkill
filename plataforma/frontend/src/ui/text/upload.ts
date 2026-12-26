import { createContext } from 'react';

import { type FileInfo, scanned } from '../../files';
import { request } from '../../http';
import { images, shrink } from '../../questions/images';

export type UploadKind = 'image' | 'file' | 'audio';
type Stored = Pick<FileInfo, 'id' | 'name' | 'status'>;

/** Lo que puede hacer quien escribe: subir, y elegir de la biblioteca de su institución si es del personal. */
export interface TextTools {
  upload: (file: File, kind: UploadKind) => Promise<Stored>;
  library: typeof images.list | null;
  /** Una imagen de la biblioteca se copia: si luego la borran de ahí, el texto la conserva. */
  copy: (id: string) => Promise<Stored>;
}

async function send(path: string, file: File, kind: UploadKind) {
  const body = new FormData();
  body.set('file', kind === 'image' ? await shrink(file) : file, file.name || 'imagen');
  body.set('kind', kind);
  return request<{ data: Stored }>('POST', path, { body }).then(({ data }) => data);
}

const institutionTools = (staff: boolean): TextTools => ({
  upload: async (file, kind) => {
    const stored = await send('/text-files', file, kind);
    return stored.status === 'PENDING'
      ? { ...stored, status: (await scanned(stored.id)) ?? 'PENDING' }
      : stored;
  },
  library: staff ? images.list : null,
  copy: (id) =>
    request<{ data: Stored }>('POST', `/text-files/copy/${id}`).then(({ data }) => data),
});

export const learnerTools = institutionTools(false);
export const staffTools = institutionTools(true);

/** El equipo de NexoSkill: sus archivos son del sitio, no de una institución. */
export const platformTools: TextTools = {
  upload: (file, kind) => send('/platform/site-files', file, kind),
  library: null,
  copy: () => Promise.reject(new Error('Sin biblioteca')),
};

export const TextToolsContext = createContext<TextTools>(learnerTools);
