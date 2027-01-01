export const texts = {
  add: 'Agregar audio, video o imagen',
  close: 'Cerrar',
  tools: 'Audio, video o imagen',
  image: 'Imagen',
  audio: 'Subir audio',
  record: 'Grabar audio',
  video: 'Subir video',
  link: 'Enlazar',
  save: '¿Mucho audio? Enlázalo y no ocupa tu espacio.',
  remove: (name: string) => `Quitar: ${name}`,
  removeShort: 'Quitar',
  linked: (n: number) =>
    `${n === 1 ? 'Este curso tiene 1 audio o video enlazado' : `Este curso tiene ${String(n)} audios o videos enlazados`} en sus preguntas. Se seguirán viendo en la copia, pero no se copian: si se borran en su sitio, dejan de verse en los dos.`,
  names: {
    image: 'Imagen',
    file: 'Archivo',
    audio: 'Audio',
    movie: 'Video',
    video: 'Video enlazado',
    site: 'Enlace',
  },
};
