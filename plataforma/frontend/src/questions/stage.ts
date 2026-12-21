import { createContext } from 'react';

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
}

export const StageContext = createContext<Stage>({
  record: () => Promise.resolve(SAMPLE_FILE),
  renewAudio: null,
  voice: '',
});
