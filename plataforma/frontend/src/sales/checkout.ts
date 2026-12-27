import type { PayForm } from './api';

type Form = Pick<
  PayForm,
  'public_key' | 'cents' | 'title' | 'email' | 'first_name' | 'last_name' | 'total'
>;

/** Los dos programas de Culqi: el formulario de pago y la comprobación del banco (3DS). */
const FORM = 'https://js.culqi.com/checkout-js';
const CHALLENGE = 'https://3ds.culqi.com';

interface Checkout {
  open: () => void;
  close: () => void;
  culqi?: () => void;
  token?: { id: string; email?: string } | null;
  error?: { user_message?: string } | null;
}
interface Challenge {
  publicKey: string;
  settings: unknown;
  options: unknown;
  generateDevice: () => Promise<string | null>;
  initAuthentication: (token: string) => Promise<void> | void;
  reset: () => void;
}
declare global {
  interface Window {
    CulqiCheckout?: new (publicKey: string, config: unknown) => Checkout;
    Culqi3DS?: Challenge;
  }
}

const loading = new Map<string, Promise<void>>();
function load(src: string): Promise<void> {
  const known = loading.get(src);
  if (known) return known;
  const script = document.createElement('script');
  const ready = new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () => {
      // Para que «Intentar otra vez» lo pida de nuevo
      loading.delete(src);
      script.remove();
      reject(new Error(src));
    };
  });
  loading.set(src, ready);
  script.src = src;
  document.head.append(script);
  return ready;
}

const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

export type Token = { source: string; email: string };

/** Abre el formulario. Quien paga puede cerrarlo sin hacer nada: entonces no avisa. */
export async function openForm(
  form: Form,
  on: { token: (token: Token) => void; error: (message: string | null) => void },
): Promise<void> {
  await Promise.all([load(FORM), load(CHALLENGE)]);
  if (!window.CulqiCheckout) throw new Error(FORM);
  const checkout = new window.CulqiCheckout(form.public_key, {
    settings: { title: form.title.slice(0, 60), currency: 'PEN', amount: form.cents },
    // Culqi rechaza un dato vacío: el que falta no se manda
    client: {
      ...(form.email && { email: form.email }),
      ...(form.first_name && { firstName: form.first_name }),
      ...(form.last_name && { lastName: form.last_name }),
    },
    options: {
      lang: 'es',
      installments: false,
      modal: true,
      // Los demás medios de Culqi se pagan después, fuera del formulario: necesitarían su propia orden
      paymentMethods: { tarjeta: true, yape: true },
      paymentMethodsSort: ['tarjeta', 'yape'],
    },
  });
  checkout.culqi = () => {
    if (checkout.token) {
      const { id, email } = checkout.token;
      checkout.close();
      on.token({ source: id, email: email ?? form.email });
    } else if (checkout.error) on.error(checkout.error.user_message ?? null);
  };
  checkout.open();
}

/** Con qué equipo se paga, para que Culqi detecte fraudes. Si no se sabe a tiempo, se paga igual. */
export async function device(publicKey: string): Promise<string | null> {
  if (!window.Culqi3DS) return null;
  try {
    window.Culqi3DS.publicKey = publicKey;
    const id = await Promise.race([window.Culqi3DS.generateDevice(), wait(5000)]);
    return typeof id === 'string' ? id.slice(0, 100) : null;
  } catch {
    return null;
  }
}

/** El banco comprueba quién paga. Devuelve su respuesta, o null si no se pudo. */
export function challenge(form: Form, token: Token): Promise<Record<string, string | null> | null> {
  const bank = window.Culqi3DS;
  if (!bank) return Promise.resolve(null);
  return new Promise((resolve) => {
    const finish = (answer: Record<string, string | null> | null) => {
      window.removeEventListener('message', listen);
      clearTimeout(timer);
      bank.reset();
      resolve(answer);
    };
    const listen = (event: MessageEvent) => {
      if (event.origin !== location.origin || typeof event.data !== 'object') return;
      const { parameters3DS, error, loading } = (event.data ?? {}) as {
        parameters3DS?: Record<string, string | null> | null;
        error?: unknown;
        loading?: boolean | null;
      };
      if (parameters3DS) {
        const { eci, xid, cavv, protocolVersion, directoryServerTransactionId } = parameters3DS;
        finish({
          eci: eci ?? null,
          xid: xid ?? null,
          cavv: cavv ?? null,
          protocolVersion: protocolVersion ?? null,
          directoryServerTransactionId: directoryServerTransactionId ?? null,
        });
        // Con «loading» en null es otro aviso, no el fin de la comprobación
      } else if (error && loading === false) finish(null);
    };
    // Un código del banco puede tardar; pasado eso, ya venció
    const timer = setTimeout(() => finish(null), 10 * 60_000);
    window.addEventListener('message', listen);
    bank.publicKey = form.public_key;
    // Si falla, lo dice nuestra página
    bank.options = { showModal: false, showLoading: true };
    bank.settings = {
      charge: { totalAmount: form.cents, returnUrl: location.href },
      card: { email: token.email },
    };
    void Promise.resolve(bank.initAuthentication(token.source)).catch(() => finish(null));
  });
}
