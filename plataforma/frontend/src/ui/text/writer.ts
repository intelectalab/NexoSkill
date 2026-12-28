import { createContext, type ReactNode } from 'react';

/** La ventana que escribe un texto con IA para ponerlo donde está el cursor. */
export type TextWriter = (props: {
  onDone: (text: string) => void;
  onClose: () => void;
}) => ReactNode;

/** Solo dentro de un curso, que es de donde salen los créditos. Fuera, el editor no muestra el botón. */
export const TextWriterContext = createContext<TextWriter | null>(null);
