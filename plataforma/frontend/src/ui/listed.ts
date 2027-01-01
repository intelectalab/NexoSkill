/** Una lista que puede venir cortada, con cuántos hay de verdad. Con `Cut` se dice. */
export type Listed<T> = T[] & { total?: number | undefined };

export const listed = <T>({ data, total }: { data: T[]; total?: number }): Listed<T> =>
  Object.assign(data, { total });
