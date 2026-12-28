import type { Role } from './api';

/** Cómo se usa una herramienta: tres pasos y un ejemplo. */
export interface HowTo {
  steps: [string, string, string];
  example: string;
}

export const guideTexts = {
  open: '¿Cómo funciona?',
  about: (name: string) => `Cómo funciona: ${name}`,
  example: 'Por ejemplo',
  done: 'Entendido',
  again: 'Lo encuentras siempre arriba, en «¿Cómo funciona?».',
};

const bank: HowTo = {
  steps: [
    'Trae tus preguntas con «Traer preguntas», o escribe una con «Crear pregunta».',
    'Revisa los borradores y publícalos: antes, ningún alumno los ve.',
    'Úsalas en el cuestionario, el simulacro o la práctica de cualquier curso.',
  ],
  example:
    'Subes tu examen en Word, revisas las 20 preguntas y las usas en dos cursos sin volver a escribirlas.',
};
const announcements: HowTo = {
  steps: [
    'Toca «Escribir un anuncio» y pon el título y el mensaje.',
    'Elige para quién es.',
    'Publícalo: a cada persona le llega un aviso.',
  ],
  example: '«Mañana la clase empieza a las 9:00», para los alumnos de un solo curso.',
};
const calendar: HowTo = {
  steps: [
    'Elige cómo verlo: Mes, Semana o Agenda.',
    'Toca «Crear», o un día, para poner algo nuevo.',
    'Arrastra algo a otro día para cambiar su fecha. Si se califica, primero te preguntamos.',
  ],
  example: 'Pasas la entrega del viernes al lunes, y a tus alumnos les llega el aviso.',
};
const challenges: HowTo = {
  steps: [
    'Toca «Crear reto» y elige los temas, el nivel y cuántas preguntas trae.',
    'Pon la meta y el premio.',
    'Publícalo: antes, los alumnos no lo ven.',
  ],
  example: '«Reto de fracciones»: 10 preguntas, meta de 80 % y 50 puntos de premio.',
};
const badges: HowTo = {
  steps: [
    'Toca «Crear insignia» y ponle un nombre, un dibujo y un color.',
    'Elige con qué se gana y cuánto hace falta.',
    'Actívala: se entrega sola, también a quien ya cumplía.',
  ],
  example: '«Lectora constante», por entregar 5 tareas.',
};
const progress: HowTo = {
  steps: [
    'Elige «A quién llamar»: junta a quienes no entran, van atrasados o están desaprobados.',
    'Toca un nombre para ver su avance en cada curso.',
    'Escríbele o recuérdale. A quien ya se le avisó esta semana no se le repite.',
  ],
  example: 'Un alumno lleva 12 días sin entrar: le envías un recordatorio desde aquí mismo.',
};

const teacher: Record<string, HowTo> = {
  '/cursos': {
    steps: [
      'Entra a un curso tocando su imagen o su nombre.',
      'En «Contenido», agrega secciones y dentro sus materiales, tareas y cuestionarios.',
      'Publica: hasta entonces, tus alumnos no ven los cambios.',
    ],
    example: 'Sección «Semana 1»: una lectura, un video y un cuestionario de 5 preguntas.',
  },
  '/aulas': {
    steps: [
      'Elige cómo entran los niños de cada aula.',
      'Autoriza la tablet o el teléfono del aula con el código.',
      'Elige los juegos de hoy: los ven al entrar.',
    ],
    example: 'Cada niño toca su dibujo en la tablet del aula y juega, sin escribir nada.',
  },
  '/por-calificar': {
    steps: [
      'Aquí se juntan las entregas de todos tus cursos.',
      'Abre una, pon la nota y escribe un comentario.',
      'Al guardar, el alumno recibe un aviso y ve su nota.',
    ],
    example: 'Calificas tres ensayos seguidos, de dos cursos, sin buscarlos uno por uno.',
  },
  '/banco': bank,
  '/alumnos': progress,
  '/calendario': calendar,
  '/anuncios': announcements,
  '/avance': {
    steps: [
      'Elige el curso.',
      'Mira hasta dónde llegó el grupo y en qué parte se quedó.',
      'Descarga el informe para Excel si lo necesitas.',
    ],
    example: 'Ves que la mitad no abrió la lectura 3 y la repasas en la próxima clase.',
  },
  '/retos': challenges,
  '/tipos': {
    steps: [
      'Busca una manera de preguntar.',
      'Toca «Probar» y respóndela como la verá tu alumno. No se guarda nada.',
      'Si te sirve, toca «Crear»: empieza con un ejemplo que puedes cambiar.',
    ],
    example: 'Para enseñar las partes de una planta, usa la de tocar sobre una imagen.',
  },
};

const administrator: Record<string, HowTo> = {
  '/calendario': {
    ...calendar,
    example: 'El feriado del 28 de julio, para toda la institución.',
  },
  '/anuncios': {
    ...announcements,
    example: '«Reunión de familias el jueves a las 6:00 p. m.», para todas las familias.',
  },
  '/cursos': {
    steps: [
      'Toca «Crear curso» y sigue los pasos: datos, imagen y docentes.',
      'Agrega su contenido y a sus alumnos.',
      'Publícalo: hasta entonces, los alumnos no lo ven.',
    ],
    example: '«Álgebra», con una docente y la sección 3.º B completa.',
  },
  '/cursos/rutas': {
    steps: [
      'Toca «Nueva ruta» y di para quién es.',
      'Agrega los cursos en el orden en que conviene llevarlos.',
      'Márcala para mostrarla a los alumnos.',
    ],
    example: '«Para quien postula a ingeniería»: Aritmética, Álgebra y Física.',
  },
  '/cursos/escala': {
    steps: [
      'Mira la escala que usa la institución.',
      'Si necesitas otra, toca «Nueva escala»: con números o con letras.',
      'Toca «Usar en la institución». Un curso puede elegir otra de la lista.',
    ],
    example: 'De 0 a 20, y se aprueba con 11.',
  },
  '/banco': bank,
  '/secciones': {
    steps: [
      'Toca «Nueva sección» y ponle un nombre.',
      'Agrega a sus alumnos.',
      'Agrega la sección a un curso: entran todos juntos.',
    ],
    example: '«4.º A 2027», con 28 alumnos que entran a sus 6 cursos de una vez.',
  },
  '/horario': {
    steps: [
      'Elige a un docente.',
      'Toca «Agregar un bloque»: qué curso, qué día y a qué hora.',
      'Se repite cada semana, y lo ven sus alumnos y sus familias.',
    ],
    example: 'Matemática, lunes de 8:00 a 9:30, en el aula 201.',
  },
  '/certificados': {
    steps: [
      'Crea una plantilla con el título, el texto y quién firma.',
      'En cada curso, en «Certificado», elige qué plantilla entrega.',
      'Se entrega solo a quien termina. Cualquiera comprueba si es auténtico con su código.',
    ],
    example: 'Un certificado de 40 horas, firmado por la dirección académica.',
  },
  '/retos': challenges,
  '/retos/insignias': badges,
  '/alumnos': {
    steps: [
      'Agrega a uno, o carga la lista completa desde Excel con «Cargar lista».',
      'A quien tiene correo le llega su invitación. Quien no, entra con un código.',
      'Agrégalos a una sección o a un curso, o escríbelos ya en el Excel.',
    ],
    example: 'Cargas una lista de 120 alumnos en un solo archivo.',
  },
  '/docentes': {
    steps: [
      'Agrega a la persona con su correo: le llega una invitación.',
      'Asígnale cursos, en los ajustes de cada curso.',
      'Si no debe poder hacer todo, dale otro rol en «Roles y permisos».',
    ],
    example: 'Una docente nueva, a cargo de dos cursos.',
  },
  '/familias': {
    steps: [
      'Agrega a la madre, al padre o al tutor con su correo.',
      'Agrega a sus alumnos y confirma el vínculo.',
      'Desde su cuenta miran notas, tareas y asistencia. No pueden cambiar nada.',
    ],
    example: 'Una madre con dos hijos los ve a los dos desde una sola cuenta.',
  },
  '/usuarios': {
    steps: [
      'Busca a alguien por su nombre, correo o código.',
      'Toca «Ver» para cambiar sus datos o ayudarle a entrar.',
      'Si ya no debe entrar, suspende su cuenta: sus cursos y notas se conservan.',
    ],
    example: 'Alguien olvidó su contraseña: le envías el enlace para elegir otra.',
  },
  '/roles': {
    steps: [
      'Mira qué puede hacer cada rol.',
      'Toca «Crear rol» para uno propio y marca sus permisos.',
      'Dáselo a alguien desde su ficha. Vale de inmediato.',
    ],
    example: '«Secretaría»: agrega personas, pero no cambia notas.',
  },
  '/avance': progress,
  '/capacitacion': {
    steps: [
      'Toca «Asignar un curso» y elige a quiénes les toca.',
      'Pon la fecha límite, y cada cuánto se repite si vence.',
      'Mira quién falta y recuérdaselo.',
    ],
    example: '«Seguridad en el trabajo», obligatorio para Operaciones, cada 12 meses.',
  },
  '/capacitacion/areas': {
    steps: [
      'Agrega las áreas de la institución.',
      'Pon a cada persona en la suya.',
      'Mira el cumplimiento de cada área y descárgalo en Excel.',
    ],
    example: 'Operaciones va en 92 % y Almacén en 60 %: ya sabes a quién recordarle.',
  },
  '/ventas/precios': {
    steps: [
      'Escribe cómo te pagan: tu Yape, tu Plin o tu cuenta.',
      'Pon el precio de cada curso y en cuántas cuotas se puede pagar.',
      'Márcalo para que se ofrezca: así aparece en tu catálogo.',
    ],
    example: '«Excel básico» a S/ 120, en un pago o hasta en 3 cuotas.',
  },
  '/ventas/planes': {
    steps: [
      'Toca «Crear un plan» y pon su precio al mes.',
      'Elige sus cursos y cuántos puede llevar cada persona.',
      'Quien se suscribe paga cada mes y elige entre ellos.',
    ],
    example: 'S/ 59 al mes por 2 cursos, a elegir entre 10.',
  },
  '/ventas/paquetes': {
    steps: [
      'Toca «Crear un paquete» y elige sus cursos.',
      'Pon un solo precio por todos.',
      'Al confirmar el pago, quien compra entra a todos.',
    ],
    example: '«Oficina completa»: Word, Excel y PowerPoint por S/ 199.',
  },
  '/ventas': {
    steps: [
      'Aquí llegan los pagos por confirmar.',
      'Compara el número de operación con tu cuenta y confirma.',
      'El alumno entra al curso enseguida. Si cobraste en persona, toca «Registrar una venta».',
    ],
    example: 'Te pagan por Yape, encuentras la operación y confirmas.',
  },
  '/ventas/cuotas': {
    steps: [
      'Mira las cuotas vencidas y las que vienen.',
      'Registra el pago cuando te lo hagan.',
      'Si alguien necesita más tiempo, cámbiale la fecha y escribe el motivo.',
    ],
    example: 'La segunda cuota vence el viernes y la pasas al lunes siguiente.',
  },
  '/ventas/mensualidades': {
    steps: [
      'Pon el nombre del cobro, el monto y qué día vence.',
      'Toca «Empezar a cobrar»: cada mes se crea el cobro de cada alumno y se avisa.',
      'Mira quién pagó y quién falta, y registra lo que cobres en persona.',
    ],
    example: '«Pensión», S/ 350, vence el 5 de cada mes con 7 días de espera.',
  },
  '/ventas/empresas': {
    steps: [
      'Toca «Agregar una empresa» y pon con quién coordinas.',
      'Agrega a sus trabajadores con una lista y elige el curso.',
      'Mira cómo va cada uno y registra los pagos de la empresa.',
    ],
    example: 'Una constructora inscribe a 30 trabajadores en «Trabajo en altura».',
  },
  '/ventas/cupones': {
    steps: [
      'Toca «Crear un cupón» y escribe su código y el descuento.',
      'Elige para qué vale, hasta cuándo y cuántas veces se usa.',
      'Compártelo: quien compra lo escribe y ve el descuento antes de pedir.',
    ],
    example: 'VERANO20: 20 % menos hasta el 31 de enero, para 50 compras.',
  },
  '/ventas/prospectos': {
    steps: [
      'Aquí llega quien pide información. También puedes tocar «Nuevo prospecto».',
      'Muévelo de etapa según avance la conversación.',
      'Anota lo que sigue y para cuándo: así nadie se queda sin respuesta.',
    ],
    example: 'Alguien preguntó por «Inglés»: lo llamas hoy y anotas volver a escribirle el jueves.',
  },
  '/pagina-publica': {
    steps: [
      'Enciende las secciones que quieras y ordénalas.',
      'Escribe en cada una y mira cómo queda en computadora y en celular.',
      'Toca «Publicar»: antes, nadie ve los cambios.',
    ],
    example: 'Portada, cursos destacados, docentes y contacto.',
  },
  '/sedes': {
    steps: [
      'Toca «Agregar una sede» y pon su nombre y dirección.',
      'Di quién es responsable y cuántas personas entran.',
      'Elígela al armar los horarios.',
    ],
    example: '«Sede Norte», para 200 personas.',
  },
  '/correos': {
    steps: [
      'Mira qué correos se envían solos, y cuándo.',
      'Cambia su texto con «Editar».',
      'Pausa los que no uses. El aviso dentro de la plataforma sigue llegando.',
    ],
    example: 'El de bienvenida, con el saludo de tu institución.',
  },
  '/herramientas': {
    steps: [
      'Pide a la herramienta sus direcciones de LTI 1.3.',
      'Toca «Registrar una herramienta» y pégalas. Después copia en ella los datos que te damos.',
      'Tus docentes la agregan a un curso como «Herramienta externa».',
    ],
    example: 'Un laboratorio de química que se abre dentro del curso y manda la nota solo.',
  },
  '/moodle': {
    steps: [
      'Elige si quieres exámenes completos o preguntas dentro del cuestionario de Moodle.',
      'Crea el enlace o la clave y pégalo en tu Moodle. Hace falta ser su administrador.',
      'El alumno entra desde su curso de siempre, y la nota vuelve sola.',
    ],
    example: 'Un docente agrega en su curso de Moodle un examen que armó aquí.',
  },
};

/** La de una pantalla, o nada si no la necesita. */
export const guideFor = (role: Role, path: string): HowTo | null =>
  (role === 'TEACHER' ? teacher : role === 'COORDINATOR' ? administrator : {})[path] ?? null;
