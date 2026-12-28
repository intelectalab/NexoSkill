/** Lo que el servidor recibe de una vez, en MB. Se comprueba antes de enviar: subir 200 MB para que digan que no es perder el tiempo. */
export const megabytes = { document: 25, audio: 30, video: 30, textFile: 20 } as const;

/** Por qué no se puede subir, o null. */
export const tooBig = (file: Blob, most: number): string | null =>
  file.size > most * 1024 * 1024
    ? `Pesa ${(file.size / 1024 / 1024).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB y se aceptan hasta ${String(most)} MB.`
    : null;
