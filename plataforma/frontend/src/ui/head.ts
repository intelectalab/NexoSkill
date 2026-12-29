import { createContext } from 'react';

/** Los dos lugares del encabezado que llena la pantalla: lo que explica, bajo el título, y sus botones, a la derecha. */
export interface HeadPlaces {
  note: HTMLElement | null;
  actions: HTMLElement | null;
  setNote: (place: HTMLElement | null) => void;
  setActions: (place: HTMLElement | null) => void;
}
export const HeadContext = createContext<HeadPlaces | null>(null);
