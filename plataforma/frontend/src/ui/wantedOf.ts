/** Los filtros de una lista como van en la dirección: sin los que están vacíos. */
export const wantedOf = (filters: Record<string, string | boolean | undefined>): string =>
  new URLSearchParams(
    Object.entries(filters).flatMap(([name, value]) =>
      value === undefined || value === '' || value === false
        ? []
        : [[name, value === true ? '1' : value.trim()]],
    ),
  ).toString();
