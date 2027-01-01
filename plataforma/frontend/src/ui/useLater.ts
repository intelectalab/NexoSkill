import { useEffect, useState } from 'react';

/** Lo que alguien está escribiendo, cuando deja de escribir. Lo demás cambia al instante. */
export function useLater(text: string): string {
  const [value, setValue] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setValue(text), 250);
    return () => clearTimeout(timer);
  }, [text]);
  return value;
}
