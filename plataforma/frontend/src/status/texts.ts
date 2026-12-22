export const texts = {
  title: 'Estado de la plataforma',
  loading: 'Comprobando…',
  allOk: 'Todo funciona.',
  someDown: 'Hay servicios sin responder.',
  noServer: 'No se pudo consultar el servidor. Revisa que esté encendido y vuelve a comprobar.',
  ok: 'Funciona',
  down: 'Sin respuesta',
  retry: 'Comprobar de nuevo',
  services: {
    database: ['Base de datos', 'Guarda cursos, personas y notas'],
    redis: ['Memoria rápida', 'Sesiones y datos temporales'],
    queue: [
      'Tareas en segundo plano',
      'Correos, avisos y archivos. Tarda hasta un minuto al encender',
    ],
    math: ['Matemática', 'Corrige fórmulas y ecuaciones'],
    antivirus: ['Antivirus', 'Revisa cada archivo que se sube'],
    realtime: ['Tiempo real', 'Avisos al instante'],
  } as Record<string, [name: string, detail: string]>,
};
