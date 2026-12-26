import { createContext } from 'react';

/** Dónde se dibuja la franja: a todo el ancho, justo debajo de la barra de arriba. */
export const BandSlot = createContext<HTMLElement | null>(null);
