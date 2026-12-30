import { createContext } from 'react';

/** Cómo se sale de la ventana en la que se está: pregunta antes si hay algo escrito. */
export const LeaveContext = createContext<(() => void) | null>(null);

/**
 * Para avisarle a la ventana que un formulario suyo se guardó. Se llama al enviarlo y devuelve lo que se llama si salió
 * bien: lo que se escriba mientras tanto, o en otro formulario de la misma ventana, sigue contando como sin guardar.
 */
export const SavingContext = createContext<((form: Element) => () => void) | null>(null);
