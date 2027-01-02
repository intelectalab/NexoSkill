import type { Role } from './api';

/** Cómo se usa una herramienta: tres pasos y un ejemplo. */
export interface HowTo {
  /** Para qué sirve, si el nombre no lo dice. */
  what?: string;
  /** Cinco solo si de verdad hacen falta. */
  steps: [string, string, string] | [string, string, string, string, string];
  example: string;
  /** «Ten en cuenta»: si pone nota, qué acepta y con qué se confunde. */
  notes?: string[];
}

export const guideTexts = {
  open: '¿Cómo funciona?',
  about: (name: string) => `Cómo funciona: ${name}`,
  example: 'Por ejemplo',
  notes: 'Ten en cuenta',
  done: 'Entendido',
};

const bank: HowTo = {
  steps: [
    'Escribe una con «Crear pregunta» o trae muchas con «Traer preguntas». ¿Son de varios tipos? Descarga ahí la plantilla de Excel: trae un ejemplo de cada tipo que acepta. Llena las tuyas y sube un solo archivo.',
    'Revisa los borradores y publícalos: antes, ningún alumno los ve.',
    'Úsalas en el cuestionario, el simulacro o la práctica de cualquier curso.',
  ],
  example:
    'Descargas la plantilla de Excel, llenas 10 de opción múltiple, 5 de verdadero o falso y 5 de relacionar, y subes un archivo con todas. También puedes subir tu examen en Word.',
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
    'Toca «Crear reto» y elige las categorías, el nivel y cuántas preguntas trae.',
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
const credits: HowTo = {
  steps: [
    'Elige qué quieres hacer con la IA: cada tarjeta te lleva al lugar.',
    'Mira cuántos créditos te quedan y cuándo vencen.',
    'Ves el costo antes de aceptar, y solo se cobra lo que se entrega.',
  ],
  example: 'Pides 10 preguntas, salen 9 bien y se cobran 9.',
};
const plan: HowTo = {
  steps: [
    'Mira qué trae tu plan y hasta cuándo está pagado.',
    'Revisa las barras: cuántos alumnos y cuánto espacio ya usas.',
    'Si algo está por llenarse, escríbenos para subir de plan.',
  ],
  example: 'La barra de alumnos va en 140 de 150: conviene ampliar antes de matricular.',
};
const messages: HowTo = {
  steps: [
    'Toca «Escribir» y elige con quién quieres hablar.',
    'Escribe tu mensaje: a la otra persona le llega un aviso.',
    'La conversación queda aquí, para volver a leerla.',
  ],
  example: 'Una mamá pregunta por una tarea y la respuesta queda en el mismo hilo.',
};
const timetable: HowTo = {
  steps: [
    'Mira tus clases por día y hora.',
    'Si estudias o enseñas en varias sedes, cada clase dice en cuál es.',
    'Lo que cambie la institución se ve aquí al momento.',
  ],
  example: 'El martes a las 10:00 tienes Matemática en el aula 3.',
};
const progress: HowTo = {
  steps: [
    'Elige «A quién llamar»: junta a quienes no entran, van atrasados o están desaprobados.',
    'Toca un nombre para ver su avance en cada curso.',
    'Escríbele o recuérdale. A quien ya se le avisó esta semana no se le repite.',
  ],
  example: 'Un alumno lleva 12 días sin entrar: le envías un recordatorio desde aquí mismo.',
};

const attendance: HowTo = {
  what: 'Junta las listas de todos los cursos: muestra qué porcentaje de las clases asistió cada alumno, y quién está faltando demasiado.',
  steps: [
    'Elige las fechas y, si quieres, un curso o un docente. Arriba ves el porcentaje de asistencia de lo que elegiste.',
    'En «Quién falta más» salen los que asisten menos del porcentaje que pongas, primero el que más falta. Las otras pestañas comparan cursos y docentes.',
    'Descarga para Excel lo que ves. Con «Excel por mes (UGEL)» bajas a cada alumno con sus asistencias, tardanzas y faltas de cada mes.',
  ],
  example:
    'Hubo 20 clases y a Ana le justificaron 2: cuentan 18. Vino a 12 y faltó a 6: asiste al 67 %, y sale en la lista porque es menos de 70 %.',
  notes: [
    'Llegar tarde cuenta como asistir. Una falta justificada no cuenta, ni a favor ni en contra.',
    'Una sesión que todavía está abierta no entra. Si en un curso nadie pasó lista, dice «Sin lista».',
    'Nada se envía solo al SIAGIE: descarga el Excel por mes y copia los números a la planilla que presenta tu institución.',
  ],
};

const scan: HowTo = {
  what: 'Para marcar la asistencia en la puerta: cada alumno acerca su carné y queda marcado en su curso.',
  steps: [
    'Antes, en el curso, entra a «Asistencia», toca «Programar una sesión» y elige «Con su carné».',
    'Al llegar los alumnos, abre esta pantalla en tu celular y acerca cada carné a la cámara, uno tras otro.',
    'Mira el nombre y «Llegó» o «Tarde». Si la cámara no lee, escribe el código que está debajo del QR.',
  ],
  example:
    'Ana acerca su carné a las 7:05 y sale «Ana Pérez · Llegó», en la lista de Álgebra de las 7:00.',
  notes: [
    'En un iPhone, abre la cámara del teléfono, apunta al carné y toca el enlace: se marca solo.',
    'Si olvidó su carné, márcalo a mano en la lista del curso, en «Asistencia».',
    'Leer dos veces el mismo carné no lo marca dos veces.',
  ],
};

const teacher: Record<string, HowTo> = {
  '/asistencia': attendance,
  '/escanear': scan,
  '/cursos': {
    steps: [
      'Entra a un curso tocando su imagen o su nombre.',
      'En «Contenido», agrega módulos y dentro sus materiales, tareas y cuestionarios.',
      'Con «Visible para los alumnos» decides si lo ven. Cada cambio se ve apenas lo guardas.',
    ],
    example: 'Módulo «Semana 1»: una lectura, un video y un cuestionario de 5 preguntas.',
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
      'Abre una, pon la nota y escribe la retroalimentación.',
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
  '/asistencia': attendance,
  '/escanear': scan,
  '/carnes': {
    what: 'El carné sirve para marcar la asistencia al llegar. Lleva un código propio, nunca el documento del alumno.',
    steps: [
      'Elige una sección o un curso y toca «Ver los carnés»: a quien nunca tuvo, se le hace.',
      'Toca «Imprimir» y recorta: salen nueve en cada hoja.',
      'Si uno se pierde, toca «Cambiar o anular» debajo de ese carné e imprime el nuevo.',
    ],
    example: 'Eliges «4.º A», imprimes cuatro hojas y repartes 32 carnés.',
    notes: [
      'Para usarlos, abre «Escanear carnés» en el celular de quien está en la puerta.',
      'Si un alumno lo olvidó, se escribe su código o se le marca a mano en la lista del curso.',
      'Anular un carné no borra la asistencia que ya marcó.',
    ],
  },
  '/calendario': {
    ...calendar,
    example: 'El feriado del 28 de julio, para toda la institución.',
  },
  '/anuncios': {
    ...announcements,
    example: '«Reunión de familias el jueves a las 6:00 p. m.», para todas las familias.',
  },
  '/avisos-emergentes': {
    steps: [
      'Toca «Crear aviso»: escribe qué dice, o sube un afiche o un video.',
      'Elige en qué parte de la pantalla sale y para quién. Al costado ves cómo queda en computadora y en teléfono.',
      'Publícalo. Lo apagas o lo cambias cuando quieras.',
    ],
    example:
      '«Ciclo de verano», abajo a la derecha, para quien marcó Ciencias y todavía no está en ese curso.',
  },
  '/cursos': {
    steps: [
      'Toca «Crear curso», escribe su nombre y empieza a llenarlo. Lo demás está en «Ajustes».',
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
      'Busca a alguien por su nombre, correo, código o documento, o mira solo alumnos o docentes.',
      'Toca «Ver» para cambiar sus datos, ayudarle a entrar o darle un segundo rol si enseña y también estudia.',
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
  '/capacitacion/registro': {
    steps: [
      'Elige el periodo y, si quieres, un área o un solo curso.',
      'Mira arriba qué dato falta y complétalo donde se indica: lo que no sabemos sale en blanco.',
      'Imprímelo para que firmen, o descárgalo en Excel. Quien no aprobó y quien debe renovar salen señalados.',
    ],
    example: 'SUNAFIL pide las capacitaciones del año: eliges de enero a hoy, imprimes y firman.',
  },
  '/ventas/precios': {
    steps: [
      'Escribe cómo te pagan: tu cuenta o tu billetera del celular.',
      'Pon el precio de cada curso y en cuántas cuotas se puede pagar.',
      'Márcalo para que se ofrezca: así aparece en tu catálogo.',
    ],
    example: '«Excel básico», en un pago o hasta en 3 cuotas.',
  },
  '/ventas/planes': {
    steps: [
      'Toca «Crear un plan» y pon su precio al mes.',
      'Elige sus cursos y cuántos puede llevar cada persona.',
      'Quien se suscribe paga cada mes y elige entre ellos.',
    ],
    example: 'Un pago al mes por 2 cursos, a elegir entre 10.',
  },
  '/ventas/paquetes': {
    steps: [
      'Toca «Crear un paquete» y elige sus cursos.',
      'Pon un solo precio por todos.',
      'Al confirmar el pago, quien compra entra a todos.',
    ],
    example: '«Oficina completa»: Word, Excel y PowerPoint por un solo precio.',
  },
  '/ventas': {
    steps: [
      'Aquí llegan los pagos por confirmar.',
      'Compara el número de operación con tu cuenta y confirma.',
      'El alumno entra al curso enseguida. Si cobraste en persona, toca «Registrar una venta».',
    ],
    example:
      'Para cuadrar la caja: en «Pagadas», elige «Efectivo» y la fecha de hoy, y toca «Descargar para Excel».',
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
    example: '«Pensión», vence el 5 de cada mes con 7 días de espera.',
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
      'Aquí llega quien pide información. También puedes tocar «Nuevo interesado».',
      'Muévelo de etapa según avance la conversación.',
      'Anota lo que sigue y para cuándo: así nadie se queda sin respuesta.',
    ],
    example: 'Alguien preguntó por «Inglés»: lo llamas hoy y anotas volver a escribirle el jueves.',
  },
  '/pagina-publica': {
    steps: [
      'Enciende las secciones que quieras y ordénalas. Salen los cursos con «Se muestra en la página pública» encendido.',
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
    notes: [
      'Más abajo están los avisos de asistencia a la familia. Empiezan apagados: marca los que quieras.',
      'Hay dos: que el alumno llegó y a qué hora, apenas marca; y que no registró asistencia, cuando la lista cierra.',
      'Sale como mucho uno de cada uno por hijo y por día. Si nadie marcó en la lista, no se avisa ninguna falta.',
      'Para apagarlos en toda la institución, quítales la marca. Cada familiar también los apaga, hijo por hijo, en «Asistencia».',
      'Los correos respetan la noche: entre las 8 p. m. y las 8 a. m. esperan a la mañana.',
    ],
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

const student: Record<string, HowTo> = {
  '/cursos': {
    steps: [
      'Elige un curso: el botón te lleva a lo que sigue.',
      'Haz las actividades en orden. Las terminadas llevan un visto.',
      'Mira tus notas y tu avance en las pestañas del curso.',
    ],
    example: 'Entras a Matemática, tocas «Continuar» y sigues donde te quedaste.',
  },
  '/catalogo': {
    steps: [
      'Mira los cursos y toca «Qué trae» para ver sus temas.',
      'Toca «Comprar»: se crea tu orden.',
      'Paga como te indica la institución y avisa. Entras cuando lo confirmen.',
    ],
    example: 'Compras «Repaso de álgebra», pagas y al confirmarse aparece en Mis cursos.',
  },
  '/calendario': {
    steps: [
      'Elige cómo verlo: Mes, Semana o Agenda.',
      'Toca una fecha para ver qué clase, entrega o examen hay.',
      'Con «Conectar calendario» lo ves también en tu teléfono.',
    ],
    example: 'El viernes aparece «Práctica calificada 1», y la tocas para abrirla.',
  },
  '/notas': {
    steps: [
      'Elige un curso para ver cada nota.',
      'Mira cuánto pesa cada una en tu promedio.',
      'Lo que dice «Por calificar» ya lo entregaste: falta que tu docente lo revise.',
    ],
    example: 'Ves que la práctica vale 30 % y la tarea 10 %.',
  },
  '/certificados': {
    steps: [
      'Termina lo obligatorio de un curso que entrega certificado.',
      'Cuando lo logras, aparece aquí solo.',
      'Descárgalo o comparte su código: cualquiera puede comprobarlo.',
    ],
    example: 'Apruebas el curso, bajas el PDF y pones el código en tu hoja de vida.',
  },
  '/anuncios': {
    steps: [
      'Lee lo último que publicó tu institución o tu docente.',
      'Toca un anuncio para verlo completo.',
      'Cuando sale uno nuevo, te avisa la campana de arriba.',
    ],
    example: '«Mañana la clase empieza a las 9:00».',
  },
  '/catalogo/compras': {
    steps: [
      'Mira tus órdenes: cada una dice si está pagada.',
      'En una por pagar, sigue las indicaciones y avisa con tu número de operación.',
      'Cuando se confirma, entras al curso desde aquí.',
    ],
    example: 'Haces la transferencia, escribes el número y la orden pasa a «Confirmando tu pago».',
  },
  '/pagos': {
    steps: [
      'Mira qué mes toca y cuándo vence.',
      'Paga como te indica la institución y avisa.',
      'Los meses pagados quedan en la lista de abajo.',
    ],
    example: 'Marzo vence el día 5: pagas y pasa a «Pagada».',
  },
  '/mi-ruta': {
    steps: [
      'Mira tus temas: cada uno dice si lo dominas o falta repasar.',
      'Toca «Practicar» en el que sigue.',
      'Vuelve cuando te toque repaso: así no se olvida.',
    ],
    example: 'Fracciones dice «Para repasar»: respondes 5 preguntas y vuelve a verde.',
  },
  '/horario': timetable,
};

const parent: Record<string, HowTo> = {
  '/avances': {
    steps: [
      'Elige a tu hijo o hija, si tienes más de uno.',
      'Toca un curso para ver sus notas y lo que terminó.',
      'Lo que dice «Por calificar» ya lo entregó.',
    ],
    example: 'Ves que en Comunicación terminó 6 de 8 actividades.',
  },
  '/agenda': {
    steps: [
      'Mira cómo le fue hoy: qué comió, si descansó y cómo estuvo.',
      'Lee la nota de su maestra.',
      'Con las flechas ves los días anteriores.',
    ],
    example: 'Hoy comió todo, durmió una hora y pintó con sus compañeros.',
  },
  '/tareas': {
    steps: [
      'Mira qué tiene por entregar y para cuándo.',
      'Lo atrasado sale primero, marcado.',
      'Si la tarea pide una foto, envíala desde aquí.',
    ],
    example: 'Falta la maqueta del viernes: le tomas una foto y la envías.',
  },
  '/asistencia': {
    steps: [
      'Mira día por día si asistió, llegó tarde o faltó.',
      'Toca una falta para justificarla y escribe el motivo.',
      'El docente responde, y te llega un aviso.',
    ],
    example: 'Faltó el lunes por una cita médica: lo escribes y queda justificada.',
    notes: [
      'Si tu institución avisa cuando llega o falta, abajo puedes apagar esos avisos para cada hijo.',
    ],
  },
  '/calendario': {
    steps: [
      'Mira sus clases, entregas y reuniones del mes.',
      'Toca una fecha para ver el detalle.',
      'Con «Conectar calendario» lo ves también en tu teléfono.',
    ],
    example: 'El jueves hay reunión de padres a las 6:00.',
  },
  '/pagos': {
    steps: [
      'Mira qué mes toca y cuándo vence.',
      'Paga como te indica la institución y avisa.',
      'Los meses pagados quedan en la lista de abajo.',
    ],
    example: 'Marzo vence el día 5: pagas y pasa a «Pagada».',
  },
  '/anuncios': {
    steps: [
      'Lee lo último que publicó tu institución o tu docente.',
      'Toca un anuncio para verlo completo.',
      'Cuando sale uno nuevo, te avisa la campana de arriba.',
    ],
    example: '«Mañana la clase empieza a las 9:00».',
  },
  '/horario': timetable,
  '/mensajes': messages,
};

const byRole: Record<Role, Record<string, HowTo>> = {
  STUDENT: student,
  PARENT: parent,
  TEACHER: {
    '/certificados': {
      steps: [
        'Mira aquí los certificados que te dieron por dictar o acompañar un curso.',
        'Ábrelo para descargarlo.',
        'Comparte su código: cualquiera puede comprobarlo.',
      ],
      example: 'Tu certificado como ponente, listo para tu hoja de vida.',
    },
    ...teacher,
    '/mensajes': messages,
    '/creditos-ia': credits,
    '/plan-y-consumo': plan,
    '/horario': timetable,
    '/presentar': {
      steps: [
        'Elige qué cursos y resultados quieres mostrar.',
        'Crea el enlace: es una página con lo que lograste.',
        'Compártelo con tu institución. Aquí ves si lo abrieron.',
      ],
      example: 'La directora abre el enlace y ve que 28 de 30 alumnos terminaron tu curso.',
    },
    '/llevar-cursos': {
      steps: [
        'Elige la institución donde enseñas.',
        'Marca los cursos y preguntas que quieres llevar.',
        'Envíalos: la institución los acepta y se copian sin alumnos ni notas.',
      ],
      example: 'Llevas «Fracciones» a tu colegio y allí lo muestras a tu sección.',
    },
  },
  COORDINATOR: {
    ...administrator,
    '/mensajes': messages,
    '/creditos-ia': credits,
    '/plan-y-consumo': plan,
    '/traslados': {
      steps: [
        'Mira qué curso o preguntas quiere traer un docente.',
        'Acéptalo o recházalo.',
        'Si lo aceptas, se copia oculto, sin alumnos ni notas.',
      ],
      example: 'La profesora Elsa trae «Fracciones» y tú decides cuándo se muestra.',
    },
    '/auditoria': {
      steps: [
        'Busca por persona o por lo que pasó.',
        'Elige las fechas.',
        'Cada línea dice quién hizo qué y cuándo. Nadie puede borrarla.',
      ],
      example: 'Buscas «nota» y ves quién cambió el promedio de un alumno, y cuándo.',
    },
    '/soporte': {
      steps: [
        'Mira primero lo que está por vencer.',
        'Abre un ticket, asígnalo y responde. Una nota interna solo la ve el personal.',
        'Márcalo como resuelto: quien preguntó puede calificar la atención.',
      ],
      example: 'Un alumno no puede ver un video: le respondes y el reloj se detiene.',
    },
    '/reclamaciones': {
      steps: [
        'Mira qué reclamos esperan respuesta y su plazo.',
        'Abre uno y escribe la respuesta: le llega a quien reclamó.',
        'Comparte el enlace del libro en tu página, como pide la ley.',
      ],
      example: 'Un reclamo del día 3 vence el 18: lo respondes antes de esa fecha.',
    },
    '/plantilla': {
      steps: [
        'Elige cómo llamas a cada cosa y qué opciones usas.',
        'Ordena lo que el alumno ve en su inicio.',
        'Revisa la muestra y guarda.',
      ],
      example: 'Cambias «Alumnos» por «Participantes» y se ve así en toda la plataforma.',
    },
    '/modulos': {
      steps: [
        'Mira qué módulos tienes encendidos.',
        'Apaga lo que no usas: sale del menú de todos.',
        'Lo que tu plan no trae lo dice, con lo que hace.',
      ],
      example: 'Apagas «Simulacros» y tus docentes dejan de verlo.',
    },
    '/integraciones': {
      steps: [
        'Mira con qué se conecta tu aula y si ya está lista.',
        'Abre la que necesitas y sigue sus pasos.',
        'Al terminar, aquí dice «Conectada».',
      ],
      example: 'Conectas Moodle y las notas viajan solas.',
    },
    '/institucion': {
      steps: [
        'Completa tus datos: nombre, RUC y contacto.',
        'Decide si cualquiera puede crear su cuenta.',
        'Revisa la zona horaria: con ella se muestran todas las fechas.',
      ],
      example: 'Dejas cerrado el registro y solo entran quienes tú agregas.',
    },
    '/apariencia': {
      steps: [
        'Parte de un estilo listo o trae los colores de tu logo.',
        'Ajusta colores, letra, forma e ingreso, y mira la muestra.',
        'Guarda: recién entonces lo ve tu gente.',
      ],
      example: 'Eliges «Campus», pones tu azul y guardas.',
    },
    '/estilos': {
      steps: [
        'Toca «Crear un estilo» y parte del que más se parezca a lo que buscas.',
        'Cambia los colores que quieras. Si uno no se lee bien, te ofrecemos el más parecido que sí.',
        'Ponle un nombre y guárdalo: tus docentes ya lo encuentran junto a los demás.',
      ],
      example: 'Partes de «Neón», pones tu azul de fondo y lo llamas «Aniversario».',
    },
  },
};

/** La de una pantalla. El inicio no lleva: ya dice qué toca ahora. */
export const guideFor = (role: Role, path: string): HowTo | null => byRole[role][path] ?? null;
