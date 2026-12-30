/** Cuánto puede pesar cada cosa, en MB. Se comprueba antes de enviar: subir 200 MB para que digan que no es perder el tiempo. */
export interface Limits {
  document: number;
  audio: number;
  video: number;
  image: number;
}
/** Lo de fábrica, hasta saber lo que decidió la institución. */
export const megabytes: Limits = { document: 25, audio: 30, video: 30, image: 10 };
export const setLimits = (limits: Limits | undefined) => void Object.assign(megabytes, limits);

/** Por qué no se puede subir, o null. */
export const tooBig = (file: Blob, most: number): string | null =>
  file.size > most * 1024 * 1024
    ? `Pesa ${(file.size / 1024 / 1024).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB y se aceptan hasta ${String(most)} MB.`
    : null;
