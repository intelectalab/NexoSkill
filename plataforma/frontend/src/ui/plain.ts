/** Un texto sin las marcas de formato, para leerlo en voz alta. */
export const plain = (text: string) =>
  text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]|^\s*(#+|-)\s/gm, '');
