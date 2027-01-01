import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';

import { asApiError } from '../http';
import { api } from '../institution/api';
import { holdLeaving, hrefOf } from '../router';
import { TemplateContext } from '../template';
import { saveTexts as t } from './saveTexts';

type Values = Record<string, unknown>;
interface Part {
  pending: Values;
  fields: Record<string, string>;
  send: ((values: Values) => Promise<void>) | null;
  together: boolean;
  last: boolean;
}
/** Lo que se dejó sin guardar en este navegador, por si se cortó la luz. */
export interface Kept {
  at: string;
  parts: Record<string, Values>;
}
type Failure = { message: string; stop: boolean } | null;

const UNAUTHENTICATED = 401;
/** Una copia más vieja ya no se ofrece. */
const DAYS = 14;
const KEEP_PAUSE = 400;

/**
 * Lo que falta guardar de una pantalla con el botón «Guardar cambios». Cada parte anota aquí lo que se cambió y cómo se
 * envía; un solo botón las guarda todas, una detrás de otra.
 */
export class SavePage {
  state: 'idle' | 'saving' | 'saved' | 'failed' = 'idle';
  message: string | null = null;
  found: Kept | null = null;
  /** Se quiere salir con cambios: qué se hará si se decide que sí. */
  leaving: (() => void) | null = null;
  /** La sesión venció al guardar: se pide la clave encima. */
  signing: ((entered: boolean) => void) | null = null;
  version = 0;

  private readonly parts = new Map<string, Part>();
  private readonly listeners = new Set<() => void>();
  private running: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** La copia de esta página. Otra pestaña con lo mismo abierto tiene la suya, y no se tocan. */
  private readonly own: string;
  /** De dónde salió `found`. */
  private source: string | null = null;

  constructor(
    /** Cómo empiezan las copias de esta pantalla. */
    private readonly place: string,
    /** Lo que nunca se deja en el navegador. */
    private readonly secret: string[] = [],
    /** Quien abrió la página: solo se guarda a su nombre. */
    private readonly person: string | null = null,
  ) {
    this.own = `${place}#${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    this.found = this.read();
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  get dirty(): boolean {
    return [...this.parts.values()].some((p) => Object.keys(p.pending).length > 0);
  }

  get wrong(): boolean {
    return [...this.parts.values()].some((p) => Object.keys(p.fields).length > 0);
  }

  /** Lo que esa parte tiene sin guardar. */
  peek<T extends object>(name: string): Partial<T> {
    return (this.parts.get(name)?.pending ?? {}) as Partial<T>;
  }

  fields(name: string): Record<string, string> {
    return this.parts.get(name)?.fields ?? NONE;
  }

  /** Las partes con algo mal escrito. */
  wrongParts(): string[] {
    return [...this.parts].flatMap(([name, p]) => (Object.keys(p.fields).length > 0 ? [name] : []));
  }

  /** `base`: lo guardado. Si el cambio lo deja igual que antes, no hay nada que guardar. */
  change(name: string, next: Values, base: Values = {}): void {
    const part = this.part(name);
    const all = { ...part.pending, ...next };
    part.pending = Object.fromEntries(
      Object.entries(all).filter(([key, value]) => !(key in base) || !same(value, base[key])),
    );
    part.fields = part.together
      ? {}
      : Object.fromEntries(
          Object.entries(part.fields).filter(([field]) => !(rootOf(field) in next)),
        );
    if (this.state !== 'saving') this.state = 'idle';
    this.message = null;
    this.keepSoon();
    this.tell();
  }

  /** Esa parte ya no tiene nada que guardar. */
  forget(name: string): void {
    const part = this.part(name);
    part.pending = {};
    part.fields = {};
    this.keep();
    this.tell();
  }

  /** Cómo se envía esa parte. Se llama en cada dibujo: siempre vale lo último. */
  bind(name: string, how: Pick<Part, 'send' | 'together' | 'last'>): void {
    Object.assign(this.part(name), how);
  }

  /** Guarda todo lo pendiente. Dice si quedó. Dos a la vez son la misma. */
  save(): Promise<boolean> {
    this.running ??= this.work().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async work(): Promise<boolean> {
    this.state = 'saving';
    this.message = null;
    this.tell();
    let failure: Failure = await this.sameness();
    const inOrder = failure
      ? []
      : [...this.parts.values()].sort((a, b) => Number(a.last) - Number(b.last));
    for (const part of inOrder) {
      const problem = await this.send(part);
      failure ??= problem;
      if (problem?.stop) break;
    }
    const good = failure === null && !this.wrong;
    this.message = failure?.message ?? null;
    this.state = failure ? 'failed' : good && !this.dirty ? 'saved' : 'idle';
    this.keep();
    this.tell();
    return good;
  }

  /** En otra pestaña pudo ingresar otra persona: lo escrito aquí no se guarda a su nombre. */
  private async sameness(): Promise<Failure> {
    if (this.person === null || !this.dirty) return null;
    try {
      const now = await api.me();
      if (now === null) return (await this.signAgain()) ? null : { message: t.expired, stop: true };
      return now.id === this.person ? null : { message: t.sign.another, stop: true };
    } catch (e) {
      return { message: asApiError(e).message, stop: true };
    }
  }

  /** Si un dato está mal, los demás se guardan igual, salvo que vayan juntos. Lo que no entró sigue pendiente. */
  private async send(part: Part): Promise<Failure> {
    part.fields = {};
    let batch = part.pending;
    if (Object.keys(batch).length === 0 || part.send === null) return null;
    part.pending = {};
    for (;;) {
      try {
        await part.send(batch);
        return null;
      } catch (e) {
        const error = asApiError(e);
        const wrong = Object.keys(error.fields).map(rootOf);
        if (wrong.length > 0) {
          part.fields = { ...part.fields, ...error.fields };
          const [bad, rest] = split(batch, wrong);
          const some = Object.keys(rest).length > 0 && Object.keys(bad).length > 0;
          if (part.together || !some) {
            part.pending = { ...batch, ...part.pending };
            return null;
          }
          part.pending = { ...bad, ...part.pending };
          batch = rest;
          continue;
        }
        const expired = error.status === UNAUTHENTICATED;
        if (expired && (await this.signAgain())) continue;
        part.pending = { ...batch, ...part.pending };
        return {
          message: expired ? t.expired : error.message,
          // Sin conexión o sin sesión, lo que sigue tampoco entra
          stop: expired || error.status === 0 || error.status >= 500,
        };
      }
    }
  }

  private async signAgain(): Promise<boolean> {
    // Lo escrito queda a salvo mientras tanto
    this.keep();
    const entered = await new Promise<boolean>((resolve) => {
      this.signing = resolve;
      this.tell();
    });
    this.signing = null;
    this.tell();
    return entered;
  }

  /** Se sale sin guardar: nada de lo escrito aquí queda, tampoco en el navegador. */
  discard(): void {
    for (const part of this.parts.values()) {
      part.pending = {};
      part.fields = {};
    }
    this.state = 'idle';
    this.message = null;
    this.keep();
    this.tell();
  }

  ask(go: (() => void) | null): void {
    this.leaving = go;
    this.tell();
  }

  /** Vuelve a poner lo que quedó sin guardar, y lo entrega para mostrarlo. */
  recover(): Record<string, Values> {
    const parts = this.found?.parts ?? {};
    for (const [name, values] of Object.entries(parts)) {
      const part = this.part(name);
      part.pending = { ...values, ...part.pending };
    }
    this.forgetFound();
    this.keep();
    this.tell();
    return Object.fromEntries(Object.keys(parts).map((name) => [name, this.peek(name)]));
  }

  dropFound(): void {
    this.forgetFound();
    this.keep();
    this.tell();
  }

  private forgetFound(): void {
    this.found = null;
    try {
      if (this.source) localStorage.removeItem(this.source);
    } catch {
      // Sin permiso para usar el almacenamiento del navegador
    }
  }

  settle(): void {
    if (this.state !== 'saved') return;
    this.state = 'idle';
    this.tell();
  }

  /** Deja la copia ya, sin esperar. */
  keep(): void {
    clearTimeout(this.timer);
    try {
      const parts: Kept['parts'] = {};
      const pending = [...this.parts].map(([name, part]) => [name, part.pending] as const);
      for (const [name, values] of pending) {
        const [, open] = split(values, this.secret);
        if (Object.keys(open).length > 0) parts[name] = open;
      }
      if (Object.keys(parts).length === 0) localStorage.removeItem(this.own);
      else localStorage.setItem(this.own, JSON.stringify({ at: new Date().toISOString(), parts }));
    } catch {
      // Sin espacio o sin permiso para guardar en el navegador: se sigue sin copia
    }
  }

  private keepSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.keep(), KEEP_PAUSE);
  }

  /** La más reciente que dejó otra visita a esta pantalla. */
  private read(): Kept | null {
    let last: Kept | null = null;
    try {
      for (const key of Object.keys(localStorage).filter((k) => k.startsWith(`${this.place}#`))) {
        const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept | null;
        if (!kept?.parts) continue;
        if (Date.now() - Date.parse(kept.at) > DAYS * 86_400_000) localStorage.removeItem(key);
        else if (!last || kept.at > last.at) {
          last = kept;
          this.source = key;
        }
      }
    } catch {
      // Una copia que no se puede leer no se ofrece
    }
    return last;
  }

  private part(name: string): Part {
    const known = this.parts.get(name);
    if (known) return known;
    const blank = { pending: {}, fields: {}, send: null, together: false };
    const part: Part = { ...blank, last: false };
    this.parts.set(name, part);
    return part;
  }

  private tell(): void {
    this.version += 1;
    this.listeners.forEach((listener) => listener());
  }
}

const NONE: Record<string, string> = {};
const rootOf = (field: string) => field.split('.')[0] ?? '';
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Lo nombrado, y lo demás. */
const split = (values: Values, names: string[]): [Values, Values] => {
  const pick = (inside: boolean) =>
    Object.fromEntries(Object.entries(values).filter(([key]) => names.includes(key) === inside));
  return [pick(true), pick(false)];
};

/** La página en la que se está. Null: aquí cada parte guarda por su cuenta. */
export const SavePageContext = createContext<SavePage | null>(null);

const useVersion = (page: SavePage | null) =>
  useSyncExternalStore(
    page?.subscribe ?? never,
    () => page?.version ?? 0,
    () => 0,
  );
const never = () => () => undefined;

/** Una pantalla con «Guardar cambios». `name` distingue su copia de las demás. */
export function useSavePage(name: string, secret: string[] = []): SavePage {
  const { me } = useContext(TemplateContext);
  const [page] = useState(
    () => new SavePage(`nexo.sin-guardar:${hrefOf('')}:${me?.id ?? ''}:${name}`, secret, me?.id),
  );
  useVersion(page);
  useEffect(() => {
    const release = holdLeaving(
      () => page.dirty,
      (go) => page.ask(go),
    );
    const closing = (event: BeforeUnloadEvent) => {
      if (page.dirty) event.preventDefault();
    };
    const hiding = () => page.keep();
    // Quien viene de Word presiona Ctrl + G o Ctrl + S; sin esto, el navegador guardaría la página en un archivo
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (!['s', 'g'].includes(event.key.toLowerCase())) return;
      event.preventDefault();
      if (page.dirty && !page.signing && !page.leaving) void page.save();
    };
    window.addEventListener('beforeunload', closing);
    window.addEventListener('pagehide', hiding);
    document.addEventListener('keydown', onKey);
    return () => {
      release();
      hiding();
      window.removeEventListener('beforeunload', closing);
      window.removeEventListener('pagehide', hiding);
      document.removeEventListener('keydown', onKey);
    };
  }, [page]);
  return page;
}

/** Una parte de la página. Sin página, `inPage` es falso y quien la usa guarda por su cuenta. */
export function useSavePart<T extends object>(
  page: SavePage | null,
  name: string,
  send: (values: Partial<T>) => Promise<void>,
  {
    together = false,
    last = false,
  }: {
    /** Si un dato está mal, no se guarda ninguno. */
    together?: boolean;
    /** Va después de las demás. */
    last?: boolean;
  } = {},
) {
  useVersion(page);
  useEffect(() => {
    page?.bind(name, { send: (values) => send(values as Partial<T>), together, last });
  });
  return {
    inPage: page !== null,
    pending: page?.peek<T>(name) ?? ({} as Partial<T>),
    fields: page?.fields(name) ?? NONE,
    saving: page?.state === 'saving',
    change: (next: Partial<T>, base?: object) =>
      page?.change(name, next as Values, base as Values | undefined),
    forget: () => page?.forget(name),
  };
}
