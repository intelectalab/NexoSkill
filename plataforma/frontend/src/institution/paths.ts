/** La cuenta de quien entró: se abre desde su nombre, arriba, y no está en el menú. */
export const ACCOUNT_PATH = '/perfil';
export const isAccount = (path: string) => /^\/perfil(\/|$)/.test(path);
