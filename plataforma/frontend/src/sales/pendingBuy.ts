import { hrefOf } from '../router';

/**
 * El curso que alguien quiso comprar en la página pública, mientras ingresa o crea su cuenta. Se guarda solo cuál es, nunca una
 * dirección: a dónde se vuelve lo decide siempre la aplicación. En el equipo y no en la pestaña, porque el enlace del correo abre otra.
 */
const key = () => `compra:${hrefOf('/')}`;
const DAY = 24 * 60 * 60 * 1000;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function keepBuy(course: string): void {
  if (!ID.test(course)) return;
  try {
    localStorage.setItem(key(), JSON.stringify({ course, at: Date.now() }));
  } catch {
    // Sin memoria en el navegador, llega al catálogo por su cuenta
  }
}

/** Cuál era, si es de hoy. */
export function pendingBuy(): string | null {
  try {
    const { course, at } = JSON.parse(localStorage.getItem(key()) ?? '{}') as Record<
      string,
      unknown
    >;
    return typeof course === 'string' &&
      ID.test(course) &&
      typeof at === 'number' &&
      Date.now() - at < DAY
      ? course
      : null;
  } catch {
    return null;
  }
}

export function forgetBuy(): void {
  try {
    localStorage.removeItem(key());
  } catch {
    // No había nada que olvidar
  }
}
