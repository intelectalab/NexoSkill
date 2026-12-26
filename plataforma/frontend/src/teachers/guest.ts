import { createContext, useContext } from 'react';

/** Quien entró con un apodo por el enlace de un docente: estudia, pero no escribe donde lo lean otros ni sube archivos. */
export const GuestContext = createContext(false);
export const useGuest = () => useContext(GuestContext);

/** Lo que otros leen, como lo ve un invitado: sin dónde escribir. */
export const readOnly = <T extends object>(shown: T | null, guest: boolean): T | null =>
  shown !== null && guest ? { ...shown, open: false, can_add: false } : shown;
