import { day } from '../dates';
import type { Lot, Shop, Tariff } from './api';

const number = new Intl.NumberFormat('es-PE');
export const many = (n: number) => number.format(n);
export const credits = (n: number) => `${many(n)} ${n === 1 ? 'crédito' : 'créditos'}`;
const last = (iso: string) => day(new Date(new Date(iso).getTime() - 1000).toISOString());

const sources: Record<Lot['source'], [one: string, several: string]> = {
  PURCHASE: ['adicional', 'adicionales'],
  PLAN: ['básico de tu plan', 'básicos de tu plan'],
  WELCOME: ['de bienvenida', 'de bienvenida'],
  GIFT: ['de regalo', 'de regalo'],
};

export const OWN_COST = 'Se paga con la cuenta de IA de tu institución. No gasta créditos.';

export const texts = {
  title: 'Inteligencia artificial',
  about: 'Lo que la IA hace por ti y los créditos que quedan. Tus alumnos no ven los créditos.',
  tasks: {
    title: 'Qué puedes hacer',
    list: {
      course: [
        'Crear un curso',
        'Dices el tema y propone los módulos, las lecciones y sus preguntas.',
      ],
      questions: ['Escribir preguntas', 'En el banco, con el botón «Crear con IA».'],
      exam: ['Leer un examen', 'Sube un PDF, un Word o una foto y copia sus preguntas al banco.'],
      material: [
        'Escribir material',
        'Abre un curso y usa «Crear con IA» en la sección que quieras.',
      ],
      review: [
        'Revisar un curso creado con IA',
        'Ábrelo: cada lección y cada pregunta espera tu visto bueno.',
      ],
    } satisfies Record<string, [string, string]>,
  },
  own: {
    back: 'Volver a Conexiones',
    title: 'Cuenta de IA propia',
    about:
      'Conecta la cuenta que tu institución ya tiene con un proveedor de IA. Se paga desde ahí, sin gastar créditos. Es opcional.',
    provider: 'Proveedor',
    where: (name: string) =>
      `La llave se crea en la página de ${name}, en «API keys». Al guardarla se prueba con un mensaje muy corto, que cobra ${name}.`,
    noPdf: (name: string) => `${name} no lee PDF: para copiar un examen, sube fotos o un Word.`,
    key: 'Llave de la cuenta',
    keyHint: (begins: string) =>
      `Empieza con «${begins}». Se guarda cifrada y no se vuelve a mostrar.`,
    limitHint:
      'Para que nadie gaste de más. Una pregunta cuenta 1; un curso, según sus temas. 0 es sin límite.',
    connect: 'Probar y guardar',
    trying: 'Probando…',
    ends: (name: string, last: string) => `Conectada con ${name}. La llave termina en ${last}.`,
    since: (on: string) => `Desde el ${on}.`,
    now: 'Mientras esté conectada, la IA no gasta los créditos de tu plan.',
    change: 'Cambiar la llave o el proveedor',
    off: 'Quitar',
    offTitle: '¿Quitar la cuenta de IA?',
    offDetail: 'La llave se borra. La IA vuelve a gastar los créditos de tu plan.',
    paid: 'Con la cuenta de tu institución',
    paidDetail: 'No gasta créditos. Lo que se usa lo cobra su proveedor de IA.',
    manage: 'Cambiar o quitar la cuenta',
    start: 'Conectar una cuenta de IA',
    offer: '¿Tu institución ya tiene una cuenta de IA? Úsala aquí',
    each: 'con la cuenta propia',
  },
  helps: {
    title: 'Ayuda con IA para tus alumnos',
    about:
      'Al practicar pueden pedir que les explique una pregunta que fallaron, por dónde empezar un tema o qué llevan flojo. No da respuestas y no aparece durante un examen.',
    on: 'Encendida',
    off: 'Apagada',
    limit: 'Ayudas al mes por alumno',
    limitHint: 'Cada ayuda gasta lo mismo que una pregunta. Las paga tu institución.',
    used: (n: number, students: number) =>
      n === 0
        ? 'Este mes nadie la usó.'
        : `Este mes: ${n === 1 ? '1 ayuda' : `${many(n)} ayudas`} a ${students === 1 ? '1 alumno' : `${many(students)} alumnos`}.`,
  },
  monthly: (n: number) => `Tu plan trae ${credits(n)} cada mes.`,
  closed: 'La creación con IA no está disponible por ahora.',
  closedOwn: 'Para crear con IA, conecta la cuenta de tu institución con un proveedor de IA.',
  left: 'Créditos disponibles',
  used: 'Usados este mes',
  none: 'Sin créditos no se puede crear con IA. Todo lo demás sigue igual.',
  lot: (l: Lot) =>
    `${many(l.remaining)} ${sources[l.source][l.remaining === 1 ? 0 : 1]}, hasta el ${last(l.expires_at)}`,
  ends: (n: number, on: string | null) =>
    `${n === 1 ? 'Vence' : 'Vencen'} ${credits(n)} ${on ? `el ${last(on)}` : 'en los próximos 7 días'}. Se usan primero.`,
  buy: 'Comprar créditos',
  askMore: 'Pedir más',
  asked: 'Tu administración ya recibió tu pedido.',
  requests: 'Pedidos de tus docentes',
  request: (needed: number | null) =>
    needed === null ? 'Pide más créditos' : `Necesita ${credits(needed)}`,
  answered: 'Listo',
  answeredTo: (name: string) => `Marcar como atendido el pedido de ${name}`,
  who: 'Quién los usó este mes',
  nobody: 'Nadie usó la IA este mes.',
  yours: 'Tu uso este mes',
  yourLimit: (n: number) => `Tu límite es de ${credits(n)} al mes.`,
  spent: 'En qué se gastan',
  tariff: {
    QUESTION: [
      'Una pregunta comprobada',
      'Con sus respuestas, errores típicos y retroalimentación',
    ],
    SHORT: ['Un contenido corto', 'Hasta 120 palabras'],
    MEDIUM: ['Un contenido medio', 'Hasta 250 palabras'],
    LONG: ['Un contenido largo', 'Hasta 450 palabras'],
    OUTLINE: ['Proponer los temas de un curso', 'Títulos y objetivo de cada tema'],
  } satisfies Record<keyof Tariff, [string, string]>,
  notCharged: 'Si la IA falla o una pregunta no pasa la revisión, no se cobra.',
  control: 'Control',
  low: 'Avisarme cuando queden menos de',
  limit: 'Máximo al mes por docente',
  noLimit: '0 es sin límite.',
  save: 'Guardar',
  saved: 'Guardado.',
  movements: 'Movimientos',
  noMovements: 'Todavía no hay movimientos.',
  /** Con la cuenta de la institución no hay saldo que se acabe: `left` es infinito. */
  cost: (n: number, left: number) =>
    left === Infinity
      ? OWN_COST
      : `Cuesta ${credits(n)}. ${left >= n ? `Después quedarán ${many(left - n)}.` : `Solo ${left === 1 ? 'queda' : 'quedan'} ${many(left)}.`}`,
  short: 'No alcanzan los créditos',
  overLimit: 'Llegaste a tu límite del mes',
  askAdmin: 'Pedir a la administración',
  askedAdmin: 'Listo. Tu administración recibió tu pedido.',
  notNow: 'Ahora no',

  write: {
    open: 'Crear con IA',
    title: 'Crear preguntas con IA',
    topic: 'Categoría',
    other: 'Una nueva: la escribo yo',
    which: 'Escribe la categoría',
    example: 'Por ejemplo, comprensión de lectura',
    level: 'Nivel',
    count: 'Cantidad',
    amount: (n: number) => `${String(n)} preguntas`,
    kinds: 'Tipos de pregunta',
    math: 'Matemáticas: fórmulas, etapas, integrales, matrices…',
    mathHint:
      'Pueden llevar números distintos para cada alumno. El sistema comprueba cada respuesta y quedan en borrador para que las revises.',
    games: 'Juegos, líneas del tiempo y gráficos',
    oneKind: 'Elige al menos un tipo.',
    material: 'Material de apoyo (opcional)',
    materialHint: 'Pega tu texto y la IA usará solo eso.',
    letters: (n: number, most: number) => `${many(n)} de ${many(most)} letras`,
    privacy: 'No pegues nombres, notas ni datos de alumnos.',
    go: 'Crear preguntas',
    working: 'Escribiendo las preguntas y comprobando sus respuestas. Tarda uno o dos minutos.',
    canClose: 'Puedes cerrar esta ventana: al volver a abrirla aquí mismo, las encuentras.',
    choose: 'Marca las que quieres usar. Las respuestas correctas están resaltadas.',
    charged: (n: number) => `Se cobró ${credits(n)}.`,
    unchecked: 'No se pudo hacer la segunda comprobación. Revisa cada respuesta antes de usarla.',
    doubt: 'Revísala con cuidado',
    use: (n: number) => `Usar esta pregunta ${String(n)}`,
    discarded: 'Descartada, no se cobró',
    keep: 'Usar las marcadas',
    again: 'Cambiar el pedido',
    close: 'Cerrar',
    done: (n: number, drafts = 0) =>
      `${n === 1 ? 'Se agregó 1 pregunta al banco.' : `Se agregaron ${String(n)} preguntas al banco.`}${
        drafts === 0
          ? ''
          : drafts === 1
            ? ' 1 quedó en borrador: revísala y publícala.'
            : ` ${String(drafts)} quedaron en borrador: revísalas y publícalas.`
      }`,
  },

  material: {
    title: 'Crear material con IA',
    working: 'Escribiendo el borrador. Tarda menos de un minuto.',
    opening: 'Abriendo el banco…',
    failed: 'La IA no respondió bien. No se gastaron créditos. Intenta otra vez.',
  },

  read: {
    title: (n: number) =>
      n === 1 ? 'Este archivo se lee con IA' : `Estos ${String(n)} archivos se leen con IA`,
    detail:
      'Copia las preguntas como están. Si el archivo no marca la respuesta correcta, no la inventa: queda por revisar.',
    most: 'Preguntas por archivo',
    upTo: (n: number) => `Hasta ${String(n)}`,
    cost: (each: number, most: number, left: number) =>
      left === Infinity
        ? OWN_COST
        : `Se cobra ${credits(each)} por pregunta encontrada: ${credits(most)} como máximo. Tienes ${String(left)}.`,
    short: (most: number, left: number) =>
      `Se necesitan hasta ${credits(most)} y tienes ${String(left)}. También puedes elegir menos preguntas.`,
    privacy:
      'El archivo va al servicio de IA y se borra al terminar. Tapa los nombres y notas de alumnos.',
    go: 'Leer con IA',
    leave: 'No leerlos',
    reading: (at: number, of: number) =>
      `Leyendo con IA ${String(at)} de ${String(of)}. Puede tardar unos minutos.`,
    again: 'Terminando de leer lo que quedó pendiente…',
    failed: 'La IA no respondió bien. No se gastaron créditos. Intenta otra vez.',
    left: 'No se leyó.',
    more: 'Tiene más preguntas de las que pediste. Sube aparte las páginas que faltan.',
    figures: (n: number) =>
      n === 1
        ? '1 pregunta necesita una figura del original. Agrégala antes de publicarla.'
        : `${String(n)} preguntas necesitan una figura del original. Agrégalas antes de publicarlas.`,
    images: 'El Word trae imágenes que no se copiaron. Revisa si alguna pregunta las necesita.',
    people: 'Traía nombres o notas de personas. No se copiaron.',
    pay: (n: number) => `Costó ${credits(n)}.`,
  },

  shop: {
    title: 'Créditos de IA',
    about:
      'Se gastan al crear cursos, contenidos y preguntas con inteligencia artificial. Se pagan aparte de tu plan.',
    have: (n: number) => `Tienes ${credits(n)}.`,
    each: (price: string, questions: number) =>
      `${price} cada uno, alcanza para unas ${many(questions)} preguntas`,
    lasts: (months: number) => (months === 1 ? 'Vencen al mes' : 'Vencen al año'),
    once: 'Es un solo pago, sin renovación. Primero se usan los que vencen antes.',
    buy: 'Comprar',
    buyThis: (n: number) => `Comprar ${credits(n)}`,
    confirm: (n: number, price: string) => `Vas a pedir ${credits(n)} por ${price}.`,
    how: 'NexoSkill te escribe para coordinar el pago por Yape, transferencia o depósito. Los créditos entran apenas se confirme.',
    order: 'Hacer el pedido',
    cancel: 'Cancelar',
    ordered: 'Pago por confirmar',
    pending: (n: number, price: string) =>
      `${credits(n)} por ${price}. Se suman apenas NexoSkill confirme tu pago.`,
    history: 'Tus compras',
    status: {
      PENDING: 'Por confirmar',
      PAID: 'Pagada',
      REJECTED: 'Cerrada sin pago',
      REFUNDED: 'Devuelta',
    } satisfies Record<Shop['purchases'][number]['status'], string>,
  },
};
