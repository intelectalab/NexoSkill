/** Una categoría de cursos como llega con los cursos: por su nombre, y el de la que la contiene. */
export interface Area {
  name: string;
  drawing?: string | null;
  parent?: string | null;
}

/** Esa y las que tiene dentro: elegir «Ciencias» incluye «Química». */
export const within = (areas: Area[], name: string) => [
  name,
  ...areas.filter((a) => a.parent === name).map((a) => a.name),
];

/** Para una lista: cada una debajo de la que la contiene. Un espacio común se perdería. */
export const areaOptions = (areas: Area[]): Record<string, string> =>
  Object.fromEntries(
    areas.map((a) => [a.name, `${a.parent ? '\u00a0\u00a0\u00a0' : ''}${a.name}`]),
  );
