import { ApiError } from '../http';
import { texts } from './texts';

/** Abre la ventana en el mismo toque, que es cuando el navegador lo permite, y la lleva a su dirección cuando llega. */
export async function newWindow(find: () => Promise<{ url: string }>): Promise<void> {
  const page = window.open('about:blank', '_blank');
  if (page === null) throw new ApiError(0, 'BLOCKED', texts.play.blocked);
  // La herramienta no debe poder cambiar esta página
  page.opener = null;
  try {
    page.location.replace((await find()).url);
  } catch (e) {
    page.close();
    throw e;
  }
}
