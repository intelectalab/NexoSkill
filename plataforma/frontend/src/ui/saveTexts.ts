import { ended } from '../dates';

export const saveTexts = {
  save: 'Guardar cambios',
  saving: 'Guardando…',
  saved: 'Guardado',
  failed: 'No se guardó',
  wrong: 'Corrige lo marcado en rojo y vuelve a guardar.',
  expired: 'Pasó mucho tiempo y tu sesión se cerró. Lo que escribiste sigue aquí.',
  leave: {
    title: 'Tienes cambios sin guardar.',
    save: 'Guardar y salir',
    discard: 'Salir sin guardar',
    cancel: 'Cancelar',
  },
  found: {
    ask: 'Quedaron cambios sin guardar.',
    at: (day: string) => ended(`Son del ${day}`),
    recover: 'Recuperar',
    discard: 'Descartar',
  },
  sign: {
    title: 'Ingresa de nuevo para guardar',
    detail: 'Pasó mucho tiempo y tu sesión se cerró. Lo que escribiste sigue aquí y se guardará.',
    as: 'Tu cuenta:',
    who: 'Correo o código',
    password: 'Contraseña',
    submit: 'Ingresar y guardar',
    other:
      '¿Ingresas con Google o Microsoft? Hazlo en otra pestaña, vuelve aquí y presiona «Ya ingresé».',
    tab: 'Abrir otra pestaña',
    ready: 'Ya ingresé',
    notYet: 'Todavía no has ingresado en este navegador.',
    another: 'Esa es otra cuenta. Ingresa con la cuenta con la que escribiste estos cambios.',
    choose: 'Tu cuenta tiene que crear su contraseña primero. Hazlo en otra pestaña y vuelve aquí.',
    cancel: 'Ahora no',
  },
};
