/** El pedido que quedó a medias o sin usar, mientras viva la pestaña: cerrar la ventana no lo pierde. */
export const memory = {
  get: (place: string) => {
    try {
      return sessionStorage.getItem(place);
    } catch {
      return null;
    }
  },
  set: (place: string, id: string | null) => {
    try {
      if (id === null) sessionStorage.removeItem(place);
      else sessionStorage.setItem(place, id);
    } catch {
      // Sin almacenamiento solo se pierde el poder volver
    }
  },
};
