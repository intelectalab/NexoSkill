import { country } from '../countries';
import type { ByHand, Filter, Method, OrderStatus, Overdue, SubscriptionStatus } from './api';

/** Yape y Plin solo existen en el Perú. Un pago ya registrado muestra siempre su medio, con `methods`. */
const inPeru = () => country() === 'PE';
const remote = {
  YAPE: 'Yape',
  PLIN: 'Plin',
  TRANSFER: 'Transferencia',
  DEPOSIT: 'Depósito',
} as const;
const byHand: Record<ByHand, string> = { ...remote, CASH: 'Efectivo', CARD: 'Tarjeta' };
export const methods: Record<Method, string> = { ...byHand, ONLINE: 'Pago en línea' };

const here = (all: Record<string, string>): Record<string, string> =>
  inPeru()
    ? all
    : Object.fromEntries(Object.entries(all).filter(([m]) => m !== 'YAPE' && m !== 'PLIN'));
/** Con qué se puede avisar un pago, según el país de la institución. */
export const remoteHere = () => here(remote);
/** Con qué puede registrar un pago la institución, según su país. */
export const byHandHere = () => here(byHand);

/** Estas, y la de un mes (monthlyTexts), se abren cargando la página entera: solo ellas dejan entrar al formulario de Culqi (docker/prod/Caddyfile). */
export const payPath = (order: string, parts = 1) =>
  `/catalogo/pagar/${order}${parts > 1 ? `?cuotas=${String(parts)}` : ''}`;
export const TEST_PAY_PATH = '/ventas/prueba-de-pago';

/** La página de cursos, para quien no tiene cuenta. */
/** La dirección que tenía la página de cursos: sigue abriendo la página pública, también a quien ya ingresó. */
export const WEB_PATH = '/cursos-y-precios';
/** La pantalla de ingreso, cuando la dirección principal muestra la página pública. */
export const DOOR_PATH = '/ingresar';

export const texts = {
  title: 'Ventas',
  about: 'Confirma los pagos que te avisan. Al confirmar, quien compró entra al curso.',
  waiting: (n: number) =>
    n === 0
      ? 'Ningún pago por confirmar'
      : n === 1
        ? '1 pago por confirmar'
        : `${String(n)} pagos por confirmar`,
  sections: 'Partes de Ventas',
  orders: 'Órdenes',
  prices: 'Precios y cómo pagar',
  bundles: 'Paquetes',
  coupons: 'Cupones',
  leads: 'Interesados',
  companies: 'Empresas',
  plans: 'Planes por mes',
  plan: {
    about:
      'Quien se suscribe paga cada mes y elige entre los cursos del plan. Puede cambiar uno por mes, y su avance siempre se guarda.',
    how: 'La orden de cada mes sale 5 días antes de la fecha de pago. Si no pagan, se espera 3 días y el plan termina: salen de los cursos que tomaron con él.',
    never:
      'Los planes por mes no se usan en kinder, primaria ni colegio: ahí no se corta el acceso por una deuda.',
    create: 'Crear un plan',
    edit: 'Cambiar el plan',
    editNote: 'Quien ya está suscrito conserva su precio y cuántos cursos elige.',
    empty: 'Todavía no hay planes.',
    monthly: (amount: string) => `${amount} al mes`,
    name: 'Nombre',
    price: 'Precio al mes, en soles',
    courses: 'Entre qué cursos se elige',
    included: 'Cuántos cursos incluye',
    includedOption: (n: number) =>
      n === 0
        ? 'Todos los que marcaste'
        : n === 1
          ? '1 curso a la vez'
          : `${String(n)} cursos a la vez`,
    picks: (n: number | null, of: number) =>
      n === null || n >= of
        ? 'Incluye todos estos cursos'
        : n === 1
          ? `Incluye 1 curso, a elegir entre ${String(of)}`
          : `Incluye ${String(n)} cursos, a elegir entre ${String(of)}`,
    notReady: 'Le faltan cursos publicados: no se ofrece',
    people: (n: number) =>
      n === 0
        ? 'Nadie suscrito'
        : n === 1
          ? '1 persona suscrita'
          : `${String(n)} personas suscritas`,
    register: 'Suscribir a alguien',
    registerTitle: (title: string) => `Suscribir a «${title}»`,
    registerDetail: (amount: string) =>
      `Para quien ya te pagó el primer mes, de ${amount}. Después elige sus cursos desde su cuenta.`,
    who: 'Quién se suscribe',
    yes: 'Suscribir',
    subscribers: 'Quién está suscrito',
    filter: 'Qué suscripciones ver',
    filters: { ACTIVE: 'Activas', ENDED: 'Terminadas' } satisfies Record<
      SubscriptionStatus,
      string
    >,
    none: {
      ACTIVE: 'Nadie tiene un plan activo.',
      ENDED: 'Ningún plan terminó todavía.',
    } satisfies Record<SubscriptionStatus, string>,
    search: 'Buscar por nombre',
    noMatch: 'Nadie coincide con lo que buscas.',
    chose: (courses: string) =>
      courses === '' ? 'Todavía no eligió cursos' : `Eligió: ${courses}`,
    renews: (day: string, late: boolean) =>
      late ? `El pago venció el ${day}` : `Paga otra vez el ${day}`,
    until: (day: string) => `No se renueva: termina el ${day}`,
    ended: (day: string) => `Terminó el ${day}`,
    late: 'Pago vencido',
    stop: 'No renovar',
    stopTitle: (who: string) => `¿Dejar de renovar el plan de ${who}?`,
    stopDetail: (day: string) => `Sigue en sus cursos hasta el ${day} y no se le cobra más.`,
    resume: 'Volver a renovar',
    annulPaid:
      'Se quita ese mes. Si es el que corre, el plan termina y sale de los cursos que tomó con él; su avance se guarda. Devolver el dinero lo haces tú, por fuera de la plataforma.',
    annulOpen: 'No se le cobra ese mes y el plan no se renueva. Recibirá el motivo.',
    confirmAsk: (who: string, amount: string) =>
      `¿Cómo te pagó ${who} los ${amount}? Al confirmar, queda pagado un mes de su plan.`,
  },
  company: {
    about:
      'Empresas que pagan los cursos de sus trabajadores. Los inscribes a todos con una lista y aquí ves cómo va cada uno.',
    add: 'Agregar una empresa',
    search: 'Buscar por nombre, contacto o RUC',
    empty: 'Todavía no hay empresas. Agrega la primera para inscribir a sus trabajadores.',
    noMatch: 'Ninguna empresa coincide con lo que buscas.',
    workers: (n: number) =>
      n === 0
        ? 'Sin trabajadores inscritos'
        : n === 1
          ? '1 trabajador'
          : `${String(n)} trabajadores`,
    owes: (amount: string) => `Debe ${amount}`,
    see: 'Ver',
    back: 'Volver a Empresas',
    edit: 'Cambiar datos',
    editTitle: 'Datos de la empresa',
    name: 'Nombre de la empresa',
    taxId: 'RUC (opcional)',
    ruc: (n: string) => `RUC ${n}`,
    contacts: 'Contactos',
    contactsDetail:
      'Con quiénes hablas ahí, cada uno con su cargo. El primero es con quien coordinas.',
    moreContacts: (n: number) => `y ${String(n)} más`,
    columns: {
      name: 'Empresa',
      contact: 'Contacto',
      reach: 'Teléfono y correo',
      tax: 'RUC',
      workers: 'Trabajadores',
    },
    sortBy: (name: string) => `Ordenar por ${name.toLowerCase()}`,
    email: 'Correo de la empresa (opcional)',
    phone: 'Teléfono de la empresa (opcional)',
    save: 'Guardar',
    remove: 'Eliminar empresa',
    removeAsk: '¿Eliminar esta empresa?',
    removeDetail: 'Todavía no contrató nada: solo se borran sus datos.',
    enroll: 'Inscribir trabajadores',
    none: 'Todavía no contrató ningún curso.',
    status: { OPEN: 'Falta que pague', PAID: 'Pagado', ANNULLED: 'Anulado' },
    late: 'Pago vencido',
    due: (day: string, late: boolean) => (late ? `Venció el ${day}` : `Vence el ${day}`),
    since: (day: string) => `Contratado el ${day}`,
    paid: (day: string, how: string) => `Pagó el ${day} por ${how}`,
    finished: (n: number, of: number) => `Terminaron ${String(n)} de ${String(of)}`,
    percent: (n: number) => `${String(n)} %`,
    out: 'Ya no está en el curso',
    never: 'Todavía no entró',
    seen: (day: string) => `Entró por última vez el ${day}`,
    addWorkers: 'Agregar trabajadores',
    addDetail: (title: string) =>
      `Entran a «${title}» por el mismo monto. Si cambió lo acordado, inscríbelos aparte con su propio monto.`,
    pay: 'Registrar el pago',
    payTitle: 'Registrar el pago de la empresa',
    payDetail: (amount: string) => `Confirma que ya te llegaron ${amount}.`,
    annul: 'Anular',
    annulTitle: (title: string) => `Anular «${title}»`,
    annulDetail:
      'Los trabajadores que entraron por aquí salen del curso y su avance se guarda. Quien también lo compró por su cuenta se queda. Si ya pagó, devolver el dinero lo haces tú.',
    annulYes: 'Anular',
    take: 'Quitar',
    takeTitle: (who: string) => `¿Quitar a ${who}?`,
    takeDetail:
      'Sale del curso y su avance se guarda. El monto de la empresa no cambia. Si lo agregas otra vez, sigue donde estaba.',
    report: 'Descargar avance',
    reportFile: 'avance-de-trabajadores.csv',
    reportHead: ['Apellidos', 'Nombres', 'Correo o código', 'Avance (%)', 'Última visita'],
    product: 'Qué contrata',
    file: 'Lista de trabajadores, en Excel o CSV',
    fileHint:
      'Quien ya tiene cuenta entra con ella: basta su correo o su código. A los demás se les crea: reciben su invitación por correo o, si no tienen, una clave que les entregas tú.',
    fileOnlyKnown:
      'Tu rol no permite agregar personas: solo entran quienes ya tienen cuenta, por su correo o su código.',
    template: 'Descargar plantilla',
    signed:
      'La empresa me dio estos datos para inscribirlos. Si hay menores de edad, tengo la autorización de su apoderado.',
    known: 'Ya inscribiste antes a:',
    all: 'Elegir a todos',
    amount: 'Monto total que paga la empresa, en soles',
    when: '¿Ya pagó?',
    notYet: 'Todavía no',
    dueOn: 'Hasta cuándo tiene para pagar (opcional)',
    submit: 'Inscribir',
    working: 'Inscribiendo…',
    enrolled: (n: number) =>
      n === 0
        ? 'No se inscribió a nadie nuevo.'
        : n === 1
          ? 'Listo. Se inscribió a 1 trabajador.'
          : `Listo. Se inscribió a ${String(n)} trabajadores.`,
    nobody: 'No se contrató nada: ninguna fila de la lista sirvió.',
    informed: 'La empresa ya les informó que verá su avance en el curso.',
    access: {
      title: 'Ingreso de la empresa',
      detail:
        'Le enviamos un enlace a su correo para que vea el avance de su personal, sin crear una cuenta. No ve notas, respuestas ni pagos, y solo aparecen las personas que ya fueron informadas.',
      noEmail: 'Escribe el correo de la empresa en «Cambiar datos» para poder enviárselo.',
      send: 'Enviar el enlace',
      again: 'Enviar otro enlace',
      close: 'Quitar el acceso',
      closeAsk: '¿Quitar el acceso de la empresa?',
      closeDetail: 'El enlace que tiene deja de servir. Puedes enviarle otro cuando quieras.',
      until: (day: string) => `El enlace sirve hasta el ${day}.`,
      over: (day: string) => `El enlace venció el ${day}. La empresa puede pedir otro al abrirlo.`,
      seen: (day: string) => `Lo abrió por última vez el ${day}.`,
      unseen: 'Todavía no lo abrió.',
      sent: 'Listo. El enlace va en camino a su correo.',
    },
    uninformed: (n: number) =>
      n === 1
        ? 'La empresa todavía no ve a 1 persona.'
        : `La empresa todavía no ve a ${String(n)} personas.`,
    markInformed: 'Ya fueron informados',
    markAsk: '¿La empresa ya les informó?',
    markDetail:
      'Al confirmarlo, la empresa verá el nombre, el avance y la última visita de todas las personas de este grupo.',
    markYes: 'Sí, ya lo saben',
  },
  site: 'Página de cursos',
  web: { link: 'Ver la página principal' },
  month: 'Cobrado en los últimos 30 días',
  late: 'Cuotas vencidas',
  lateCount: (n: number) => (n === 1 ? '1 persona' : `${String(n)} personas`),
  monthOfPlan: 'Un mes de plan',
  part: (n: number, of: number) => `Cuota ${String(n)} de ${String(of)}`,
  due: (day: string, late: boolean) => (late ? `venció el ${day}` : `vence el ${day}`),
  expired: 'Vencida',
  includes: (courses: string) => `Incluye: ${courses}`,
  discount: (code: string, amount: string) => `Cupón ${code}: ${amount} menos`,
  monthCount: (n: number) => (n === 1 ? '1 venta' : `${String(n)} ventas`),
  /** La tabla de «Ventas y pagos». */
  list: {
    label: 'Ventas y pagos',
    one: 'venta',
    many: 'ventas',
    columns: {
      who: 'Alumno',
      course: 'Curso',
      concept: 'Concepto',
      amount: 'Monto',
      created: 'Registrada',
      paid: 'Cobrada',
      status: 'Estado',
    },
    whole: 'Pago único',
    paidOn: (day: string) => `Cobrada el ${day}`,
    anyMethod: 'Todos',
    anyCourse: 'Todos los cursos',
    on: 'Contar por',
    ons: { '': 'El día en que se cobró', CREATED: 'El día en que se registró' },
    paid: { from: 'Cobradas desde', to: 'Cobradas hasta' },
    created: { from: 'Registradas desde', to: 'Registradas hasta' },
    min: 'Monto desde',
    max: 'Monto hasta',
    by: 'Quién registró',
    anybody: 'Cualquiera',
    totals: {
      REVIEW: 'Por confirmar, con estos filtros',
      PENDING: 'Sin pagar, con estos filtros',
      PAID: 'Cobrado, con estos filtros',
      CANCELLED: 'Anulado, con estos filtros',
    } satisfies Record<Filter, string>,
    byPayment: 'por día de cobro',
    byCreation: 'por día de registro',
  },
  filter: 'Qué órdenes ver',
  filters: {
    REVIEW: 'Por confirmar',
    PENDING: 'Sin pagar',
    PAID: 'Pagadas',
    CANCELLED: 'Anuladas',
  } satisfies Record<Filter, string>,
  empty: {
    REVIEW: 'No hay pagos por confirmar. Cuando alguien avise que pagó, aparece aquí.',
    PENDING: 'Nadie tiene una compra sin pagar.',
    PAID: 'Todavía no hay ventas pagadas.',
    CANCELLED: 'No hay órdenes anuladas.',
  } satisfies Record<Filter, string>,
  noMatch: 'Ninguna orden coincide con lo que buscas.',
  search: 'Buscar por nombre, orden u operación',
  status: {
    PENDING: 'Sin pagar',
    REVIEW: 'Por confirmar',
    PAID: 'Pagada',
    CANCELLED: 'Anulada',
    REFUNDED: 'Anulada después de pagar',
  } satisfies Record<OrderStatus, string>,
  number: (n: number) => `Orden ${String(n)}`,
  operation: (method: string, reference: string | null) =>
    reference ? `${method}, operación ${reference}` : method,
  reason: (reason: string) => `Motivo: ${reason}`,
  confirm: 'Confirmar pago',
  confirmTitle: 'Confirmar el pago',
  confirmReported: (who: string, amount: string, how: string) =>
    `${who} avisó que pagó ${amount} por ${how}. Confirma solo si ese dinero ya te llegó.`,
  confirmAsk: (who: string, amount: string) =>
    `¿Cómo te pagó ${who} los ${amount}? Al confirmar, entra al curso.`,
  confirmYes: 'Sí, me llegó',
  confirmPay: 'Confirmar',
  reject: 'No llegó',
  rejectTitle: 'El pago no llegó',
  rejectDetail: (who: string) => `${who} recibirá el motivo y podrá corregir el número.`,
  rejectYes: 'Avisarle',
  annul: 'Anular',
  annulTitle: (n: number) => `Anular la orden ${String(n)}`,
  annulPlan: 'Se anula la compra entera, con todas sus cuotas.',
  annulPaid:
    'Sale del curso y su avance se guarda. Devolver el dinero lo haces tú, por fuera de la plataforma.',
  annulOnline: (gateway: string) =>
    `Sale del curso y su avance se guarda. Se pagó en línea: devuelve el dinero desde ${gateway}.`,
  annulOpen: 'Quien compró recibirá el motivo. Podrá pedir el curso otra vez.',
  annulYes: 'Anular orden',
  why: 'Motivo',
  cancel: 'Cancelar',
  register: 'Registrar una venta',
  registerDetail:
    'Para lo que cobraste en persona o por fuera. El alumno entra al curso enseguida.',
  buyer: 'Quién compra',
  pick: 'Elegir',
  change: 'Cambiar',
  product: 'Qué compra',
  chooseProduct: 'Elige un curso o un paquete',
  bundleName: (title: string) => `Paquete: ${title}`,
  amount: 'Precio total, en soles',
  parts: 'En cuántas cuotas',
  partsOption: (n: number) => (n === 1 ? 'Un solo pago' : `${String(n)} cuotas, una por mes`),
  firstPart: (each: string) => `Hoy pagó la primera, de ${each}. Las demás quedan por cobrar.`,
  maxParts: 'Se puede pagar en',
  maxPartsOption: (n: number) => (n === 1 ? 'Un solo pago' : `Hasta ${String(n)} cuotas`),
  method: 'Cómo pagó',
  chooseMethod: 'Elige',
  reference: 'Número de operación (si tiene)',
  registerYes: 'Registrar venta',
  registered: (who: string, course: string) => `Listo. ${who} ya está en «${course}».`,
  howToPay: 'Cómo te pagan',
  howToPayHint: () =>
    `Lo lee quien compra. Escribe ${inPeru() ? 'tu número de Yape o Plin, o tu cuenta' : 'tu cuenta'}, y a nombre de quién está.`,
  howToPayField: 'Instrucciones para pagar',
  howToPayPlaceholder: () =>
    inPeru()
      ? 'Yape al 999 888 777, a nombre de Academia Los Olivos.'
      : 'Transferencia a la cuenta 123 456 789, a nombre de Academia Los Olivos.',
  save: 'Guardar',
  saved: 'Guardado.',
  overdue: 'Si una cuota vence y no la pagan',
  overdueHint:
    'Se espera 3 días. Al confirmar el pago, todo se abre otra vez. Un examen que ya empezó se termina siempre.',
  overdueNever:
    'En kinder, primaria y colegio no se corta el acceso por una deuda. Quien debe recibe un aviso.',
  overdueOptions: {
    NO_CUT: 'No se corta nada: solo recibe un aviso',
    KEEP_DONE: 'Conserva lo que terminó; lo demás espera',
    CLOSE_COURSE: 'El curso entero queda en espera',
  } satisfies Record<Overdue, string>,
  bundlesHint: 'Varios cursos a un solo precio. Al confirmar el pago, quien compra entra a todos.',
  noBundles: 'Todavía no hay paquetes.',
  newBundle: 'Crear un paquete',
  editBundle: 'Cambiar el paquete',
  edit: 'Cambiar',
  bundleTitle: 'Nombre',
  bundleSummary: 'De qué trata (opcional)',
  bundleCourses: 'Cursos que incluye',
  bundlePrice: 'Precio, en soles',
  notListed: 'No se ofrece',
  notReady: 'Le falta un curso visible: no se ofrece',
  couponsHint: 'Quien compra escribe el código y ve el descuento antes de pedir.',
  noCoupons: 'Todavía no hay cupones.',
  newCoupon: 'Crear un cupón',
  editCoupon: 'Cambiar el cupón',
  code: 'Código',
  codeHint: 'De 3 a 20 letras y números, sin espacios.',
  percent: 'Descuento, en porcentaje',
  percentOff: (n: number) => `${String(n)} % menos`,
  validFor: 'Vale para',
  someCourses: 'Solo estos cursos',
  manyCourses: (n: number) => `${String(n)} cursos`,
  couponCourses: 'En qué cursos vale',
  everything: 'Todos los cursos y paquetes',
  maxUses: 'Cuántas veces se puede usar',
  startsOn: 'Desde',
  endsOn: 'Hasta',
  uses: (used: number, max: number) => `Usado ${String(used)} de ${String(max)} veces`,
  dates: (from: string, to: string) => `Del ${from} al ${to}`,
  active: 'Se puede usar',
  couponOff: 'Apagado',
  couponExpired: 'Vencido',
  usedUp: 'Agotado',
  coursePrices: 'Precio de cada curso',
  coursePricesHint:
    'Solo salen los cursos publicados. Los que no ofreces no se ven en el catálogo.',
  noCourses: 'Todavía no hay cursos publicados.',
  raise: 'Cambiar varios precios',
  price: 'Precio, en soles',
  priceOf: (course: string) => `Precio de «${course}», en soles`,
  offered: 'Se ofrece en el catálogo',
  public: 'Se muestra en la página pública',
  featured: 'Destacarlo: va primero en la página pública',
  free: 'Se puede probar gratis',
  freeOption: (n: number) =>
    n === 0 ? 'No' : n === 1 ? 'El primer módulo' : `Los ${String(n)} primeros módulos`,
  freeHint:
    'En la parte gratis se abren las lecturas, los videos y las actividades. Las tareas, los cuestionarios y los foros se abren al comprar.',
  freeNeeds: 'Para dejar probar gratis este curso, necesita dos módulos con contenido.',
  withoutOrder: (n: number) =>
    n === 1
      ? '1 matriculado no tiene orden de venta.'
      : `${String(n)} matriculados no tienen orden de venta.`,
  seeWho: 'Ver quiénes',
  trying: (n: number) =>
    n === 1 ? '1 persona lo está probando' : `${String(n)} personas lo están probando`,
  shopBlock: {
    title: 'Cursos por descubrir',
    see: 'Ver los cursos en venta',
    all: (n: number) => `Ver los ${String(n)} que puedes llevar`,
  },
  explore: {
    areas: '¿Qué quieres aprender?',
    back: 'Todas las categorías',
    count: (n: number) => (n === 1 ? '1 curso' : `${String(n)} cursos`),
    progress: (area: string) => `Lo que llevas de ${area}`,
    sofar: (percent: number, n: number) =>
      n === 1
        ? `Llevas ${String(percent)}\u00a0% de un curso`
        : `Llevas ${String(percent)}\u00a0% de tus ${String(n)} cursos`,
    loose: 'Más cursos',
    search: 'Buscar un curso',
    nothing: (search: string) =>
      search === '' ? 'Por ahora no hay cursos aquí.' : `Ningún curso coincide con «${search}».`,
    level: 'Nivel',
    all: 'Todos',
    unsure: '¿No sabes por dónde empezar?',
    fiveQuestions:
      'Responde 5 preguntas, de la más fácil a la más difícil, y te proponemos un nivel.',
    find: 'Descubrir mi nivel',
    repeat: 'Repetir la prueba',
    testTitle: (area: string) => `Tu nivel en ${area}`,
    noMark: 'No es una nota y no cambia tu avance. Si no sabes una, responde lo que te parezca.',
    leave: 'Seguir después',
    result: (level: string) => `Tu nivel: ${level}`,
    right: (n: number, total: number) => `Acertaste ${String(n)} de ${String(total)}.`,
    guide: 'Es una guía: puedes empezar por el curso que quieras.',
    see: 'Ver los cursos',
  },
  catalog: {
    title: 'Explorar cursos',
    forYou: 'Para ti',
    forYouWhy: (choice: string) => `Porque elegiste ${choice}.`,
    noInterest: 'Todavía no elijo',
    plans: 'Planes por mes',
    subscribe: 'Suscribirme',
    subscribeTitle: (title: string) => `Suscribirte a «${title}»`,
    subscribeDetail: (amount: string) =>
      `Pagas ${amount} cada mes. Cuando se confirme el primer pago, eliges tus cursos. Puedes cancelar cuando quieras y sigues hasta el fin del mes pagado.`,
    yourPlan: 'Es tu plan',
    seePlan: 'Ver mi plan',
    onePlan: 'Podrás tomarlo cuando termine el que tienes.',
    about: 'Elige un curso y crea tu orden. En «Mis compras» ves cómo pagarla.',
    purchases: 'Mis compras',
    empty: 'Por ahora no hay cursos en venta.',
    inside: 'Ya estás en este curso',
    enter: 'Entrar',
    buy: 'Comprar',
    tryOut: 'Probar gratis',
    gratis: 'Gratis',
    tellMe: 'Avisarme cuando haya un cupo',
    leaveWait: 'Ya no esperar',
    waiting: (place: number) =>
      place === 1
        ? 'Te avisaremos cuando haya un cupo.'
        : `Te avisaremos cuando haya un cupo. Hay ${String(place - 1)} antes que tú.`,
    keepTrying: 'Seguir probando',
    free: (n: number) =>
      n === 1 ? 'El primer módulo es gratis' : `Los ${String(n)} primeros módulos son gratis`,
    pay: 'Ver cómo pagar',
    review: 'Estamos confirmando tu pago',
    content: 'Qué trae',
    count: (n: number) => (n === 1 ? '1 actividad' : `${String(n)} actividades`),
    bundles: 'Paquetes',
    single: 'Cursos',
    others: 'Más cursos',
    featured: 'Cursos destacados',
    inBundle: 'Ya estás en todos sus cursos',
    upTo: (n: number, each: string) => `o ${String(n)} cuotas de ${each}`,
    coupon: 'Cupón de descuento (opcional)',
    apply: 'Aplicar',
    applied: (amount: string) => `Descuento: ${amount}`,
    howMany: 'Cómo quieres pagar',
    once: 'Un solo pago',
    partsOf: (n: number, each: string) => `${String(n)} cuotas de ${each}`,
    total: 'Total',
    lastPart: (amount: string) => `La última es de ${amount}.`,
    monthly: 'Pagas la primera hoy y las demás cada mes. Entras con la primera.',
    notYet: 'Se crea tu orden y te mostramos cómo pagarla. Todavía no se cobra nada.',
    buyTitle: (course: string) => `Comprar «${course}»`,
    buyYes: 'Crear mi orden',
  },
  checking: 'Pago en línea por comprobar',
  checkingHelp: (gateway: string) =>
    `Se cortó la respuesta de un pago en línea. La plataforma lo averigua sola cada 5 minutos. Si sigue así después de 15, busca el pago en ${gateway} antes de confirmar o anular.`,
  /** Dónde se busca un pago o se devuelve, según con qué se cobró. */
  gatewayPlace: (gateway: string | null | undefined) =>
    gateway === 'MERCADOPAGO' ? 'tu cuenta de Mercado Pago' : 'tu CulqiPanel',
  online: {
    title: 'Pago en línea',
    about:
      'Quien compra paga con tarjeta y entra al curso en el momento. El dinero va directo a tu cuenta de la pasarela, que cobra su comisión. NexoSkill no lo toca.',
    provider: 'Con qué cobras',
    providers: { CULQI: 'Culqi', MERCADOPAGO: 'Mercado Pago' } as Record<string, string>,
    /** Qué hace distinto a cada una. */
    choose: {
      CULQI: 'Tarjeta o Yape, sin salir de la plataforma. Solo en soles.',
      MERCADOPAGO:
        'Se paga en la página de Mercado Pago y se vuelve aquí. En la moneda del país de tu cuenta.',
    } as Record<string, string>,
    awayWhere:
      'En mercadopago.com, en Tus integraciones, crea una aplicación de pagos en línea y copia su Access Token de producción.',
    accessKey: 'Access Token',
    accessHint: 'Empieza con APP_USR-. Se guarda cifrada y no se vuelve a mostrar.',
    accountOf: (name: string) => `Cobras con ${name}`,
    range: (least: string, most: string) => `Admite pagos de ${least} a ${most}.`,
    awayTrial: 'Es una llave de prueba: tus alumnos todavía no ven el pago en línea.',
    where:
      'Necesitas una cuenta en Culqi. Las llaves están en tu CulqiPanel, en Desarrollo, API Keys.',
    publicKey: 'Llave pública',
    publicHint: 'Empieza con pk_live_ o, si es de prueba, con pk_test_.',
    secretKey: 'Llave privada',
    secretHint: 'Empieza con sk_live_ o sk_test_. Se guarda cifrada y no se vuelve a mostrar.',
    connect: 'Conectar',
    live: 'Conectado',
    trial: 'En prueba',
    liveNow: 'Quien compra ya puede pagar en línea.',
    trialNow:
      'Son llaves de prueba: tus alumnos todavía no ven el pago en línea. Haz un pago de prueba y, si sale bien, cambia a las llaves reales.',
    secretEnds: (last: string) => `Llave privada terminada en ${last}`,
    test: 'Hacer un pago de prueba',
    change: 'Cambiar las llaves',
    off: 'Desconectar',
    offTitle: '¿Desconectar el pago en línea?',
    offDetail:
      'Nadie podrá pagar en línea hasta que lo conectes otra vez. Las ventas ya pagadas no cambian.',
  },
  pay: {
    title: 'Pagar en línea',
    testTitle: 'Pago de prueba',
    testAbout:
      'No se cobra nada. Usa la tarjeta de prueba 4111 1111 1111 1111, con vencimiento 09/30 y CVV 123.',
    away: (amount: string) => `Pagar ${amount} con Mercado Pago`,
    awayAbout: 'Pagas en la página de Mercado Pago y vuelves aquí. Tienes 15 minutos para hacerlo.',
    leaving: 'Te llevamos a Mercado Pago…',
    checking: 'Comprobando tu pago…',
    awayUnknown: 'Todavía no vemos tu pago',
    awayUnknownDetail:
      'Si ya pagaste, puede tardar unos minutos: lo verás en «Mis compras». Si no llegaste a pagar, sigue donde lo dejaste.',
    again: 'Volver a Mercado Pago',
    recheck: 'Comprobar otra vez',
    secure: 'Escribes tu tarjeta o tu código de Yape en el formulario de Culqi. Aquí no se guarda.',
    pay: (amount: string) => `Pagar ${amount}`,
    loading: 'Abriendo el formulario…',
    charging: 'Haciendo el pago. No cierres esta página.',
    asking: 'Tu banco quiere comprobar que eres tú. Sigue lo que te pide.',
    paid: 'Pago hecho',
    paidDetail: 'Ya puedes entrar.',
    planPaid: 'Tu plan está activo.',
    seePlan: 'Ver mi plan',
    testPaid: 'Funciona. No se cobró nada.',
    testNext: 'Ahora cambia a las llaves reales para que tus alumnos puedan pagar.',
    unknown: 'Todavía no sabemos si se cobró',
    unknownDetail:
      'Se cortó la conexión con Culqi. No pagues otra vez: lo estamos averiguando y en unos 15 minutos lo verás en «Mis compras».',
    testUnknown: 'Culqi no respondió. Intenta otra vez en unos minutos.',
    noForm: 'No se pudo abrir el formulario de Culqi. Revisa tu conexión y vuelve a intentar.',
    notYou: 'Tu banco no pudo comprobar que eres tú, y no se cobró nada. Intenta otra vez.',
    failed: 'No se pudo hacer el pago y no se cobró nada. Intenta otra vez.',
    enter: 'Entrar al curso',
    enterMany: 'Ir a mis cursos',
    purchases: 'Mis compras',
    prices: 'Volver a Precios y cómo pagar',
  },
  mine: {
    title: 'Mis compras',
    all: 'Ver todas mis compras',
    plan: {
      title: (name: string) => `Tu plan: ${name}`,
      courses: 'Los cursos de tu plan',
      chosen: (n: number, of: number | null) =>
        of === null
          ? n === 1
            ? '1 curso elegido'
            : `${String(n)} cursos elegidos`
          : `${String(n)} de ${String(of)} elegidos`,
      none: 'Todavía no elegiste ninguno.',
      choose: 'Elegir un curso',
      chooseTitle: 'Elegir un curso de tu plan',
      which: 'Qué curso',
      pick: 'Elige uno',
      noOptions: 'Ya estás en todos los cursos de este plan.',
      change: 'Cambiar',
      changeTitle: (course: string) => `Cambiar «${course}» por otro`,
      changeDetail: 'Sales de ese curso y tu avance se guarda. Puedes hacer un cambio por mes.',
      changeYes: 'Cambiar curso',
      changed: 'Ya hiciste el cambio de este mes. Podrás hacer otro cuando se renueve.',
      renews: (day: string, late: boolean) =>
        late
          ? `El pago venció el ${day}. Págalo para no perder tus cursos.`
          : `El siguiente pago es el ${day}.`,
      until: (day: string) => `Lo cancelaste: tienes tus cursos hasta el ${day}.`,
      cancel: 'Cancelar mi plan',
      cancelTitle: '¿Cancelar tu plan?',
      cancelDetail: (day: string) =>
        `No se te cobra más. Sigues en tus cursos hasta el ${day} y tu avance se guarda.`,
      cancelYes: 'Sí, cancelar',
      cancelNo: 'Volver',
      resume: 'Seguir con mi plan',
    },
    back: 'Explorar cursos',
    empty: 'Todavía no compraste ningún curso.',
    see: 'Ver los cursos en venta',
    status: {
      PENDING: 'Falta pagar',
      REVIEW: 'Confirmando tu pago',
      PAID: 'Pagada',
      CANCELLED: 'Anulada',
      REFUNDED: 'Anulada',
    } satisfies Record<OrderStatus, string>,
    payOnline: () => (inPeru() ? 'Pagar con tarjeta o Yape' : 'Pagar en línea'),
    payOnlineHint: 'Entras al curso en el momento.',
    otherWay: 'O paga de otra forma',
    checking: 'Comprobando tu pago',
    checkingDetail:
      'Se cortó la respuesta de tu pago en línea. No pagues otra vez: en unos 15 minutos sabremos si se cobró.',
    howToPay: 'Cómo pagar',
    askThem: 'Tu institución todavía no escribió cómo se paga. Pregúntale antes de pagar.',
    report: 'Ya pagué',
    reportTitle: 'Avisar que ya pagué',
    method: 'Cómo pagaste',
    receipt: 'Comprobante (opcional)',
    receiptHint: 'Una foto de la constancia o su PDF, de hasta 10 MB.',
    seeReceipt: 'Ver comprobante',
    receiptWaits: 'Comprobante en revisión',
    reference: 'Número de operación',
    referenceHint: 'Está en la constancia de tu pago.',
    send: 'Enviar',
    fix: 'Corregir el número',
    waiting: 'La institución revisa que haya llegado. Te avisaremos.',
    rejected: (reason: string) => `No encontraron tu pago. ${reason}`,
    enter: 'Entrar al curso',
    enterMany: 'Ir a mis cursos',
    installments: 'Tus cuotas',
    cancel: 'Ya no lo quiero',
    cancelTitle: '¿Anular esta compra?',
    cancelDetail:
      'Si ya pagaste, no la anules: avisa tu pago. Puedes volver a pedir el curso después.',
    cancelYes: 'Anular compra',
    cancelNo: 'Volver',
  },
};

/** La constancia que adjunta quien paga. */
export const receipts = {
  label: 'Comprobante (opcional)',
  hint: 'Una foto de la constancia o su PDF, de hasta 10 MB.',
  see: 'Ver comprobante',
  waits: 'El antivirus revisa su comprobante.',
};
