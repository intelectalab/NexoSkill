import { createContext } from 'react';

import type { PieceTold } from './api';

/** El ejemplo de un tipo con audio no trae archivo: el navegador lo lee en voz alta. */
export const SAMPLE_FILE = '00000000-0000-0000-0000-000000000000';

/** Dónde se está respondiendo: en el curso o en la vista previa del docente, que no guarda nada. */
export interface Stage {
  /** Sube la voz del alumno y devuelve el archivo con el que se responde. */
  record: (audio: Blob) => Promise<string>;
  /** Pide otro enlace al audio: cada uno dura 10 minutos. */
  renewAudio: (() => Promise<string>) | null;
  /** Lo que se lee en voz alta si no hay audio. */
  voice: string;
  /** Dice cómo quedó una pieza al colocarla. Sin él, o con null, se sabe al comprobar: así es donde se corrige al final. */
  piece?: (piece: string, to: string) => Promise<PieceTold>;
}

export const StageContext = createContext<Stage>({
  record: () => Promise.resolve(SAMPLE_FILE),
  renewAudio: null,
  voice: '',
});
