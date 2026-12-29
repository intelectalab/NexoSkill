import { createContext } from 'react';

/** Cómo se sale de la ventana en la que se está: pregunta antes si hay algo escrito. */
export const LeaveContext = createContext<(() => void) | null>(null);
