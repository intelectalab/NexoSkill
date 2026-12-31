import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { TextFiles } from '../../ui/text/place';
import { useLoad } from '../../ui/useLoad';
import { OUTSIDE_FILES, type Popup, popups, type Shown } from './api';
import { goesHere, type Place } from './place';
import { close, isDue, remember } from './seen';
import { Stage } from './Stage';
import { texts } from './texts';

const NONE: Shown = { data: [], most: 0 };

/**
 * Los avisos emergentes de una pantalla. Sin `place` no sale ninguno y los abiertos se quitan: ahí se está haciendo algo que
 * no se interrumpe. Si no se pudieron traer no se dice nada: es promoción, no algo que falte.
 */
export function Popups({
  place,
  viewer,
}: {
  place: Place | null;
  /** El rol con que mira. Null: no ingresó. */
  viewer: string | null;
}) {
  const quiet = place === null;
  // Al volver de un examen se piden otra vez: puede haber cambiado lo que le toca
  const [round, setRound] = useState({ quiet, n: 0 });
  if (round.quiet !== quiet) setRound({ quiet, n: round.n + (quiet ? 0 : 1) });
  const key = `${viewer ?? ''}/${String(round.n)}`;
  const [got] = useLoad(async (signal) => {
    if (quiet) return { key, ...NONE };
    const { data, most } = await popups.shown(viewer !== null, signal);
    return { key, most, data: data.filter((p) => isDue(p)) };
  }, key);
  if (place === null || got === null || got.key !== key || got.data.length === 0) return null;
  const open = <Open key={key} list={got.data} most={got.most} place={place} />;
  return viewer !== null ? open : <TextFiles value={OUTSIDE_FILES}>{open}</TextFiles>;
}

/** Otra ventana abierta: un anuncio al entrar, un formulario. El aviso espera. */
const isCovered = () => document.querySelector('dialog[open]:not([data-aviso])') !== null;

function Open({ list, most, place }: { list: Popup[]; most: number; place: Place }) {
  const [ready, setReady] = useState<string[]>([]);
  const [open, setOpen] = useState<string[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  const here = list.filter((p) => goesHere(p, place) && !closed.includes(p.id));
  const seen = here.filter((p) => open.includes(p.id));

  const next: Popup[] = [];
  for (const popup of here) {
    if (open.includes(popup.id) || !ready.includes(popup.id)) continue;
    const others = [...seen, ...next];
    if (most > 0 && others.length >= most) break;
    if (popup.queue === 'AFTER' && others.some((o) => o.position === popup.position)) continue;
    if (popup.backdrop && others.some((o) => o.backdrop)) continue;
    next.push(popup);
  }
  const wanted = next.map((p) => p.id).join();
  useEffect(() => {
    if (wanted === '') return;
    const ids = wanted.split(',');
    const look = () => {
      if (isCovered()) return;
      list.filter((p) => ids.includes(p.id)).forEach((p) => remember(p));
      setOpen((now) => [...now, ...ids.filter((id) => !now.includes(id))]);
    };
    const first = setTimeout(look, 0);
    const again = setInterval(look, 500);
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [wanted, list]);

  const shut = (popup: Popup) => {
    close(popup);
    setClosed((now) => [...now, popup.id]);
  };
  const loose = seen.filter((p) => !p.backdrop);
  const last = open.findLast((id) => loose.some((p) => p.id === id));
  const front = loose.find((p) => p.id === last);
  const frame = useFrame();
  return (
    <>
      {here
        .filter((p) => !ready.includes(p.id))
        .map((p) => (
          <Trigger
            key={p.id}
            popup={p}
            onReady={() => setReady((now) => (now.includes(p.id) ? now : [...now, p.id]))}
          />
        ))}
      <p role="status" className="sr-only">
        {front && texts.arrived(front.title)}
      </p>
      {front && <EscapeKey key={front.id} onPress={() => shut(front)} />}
      {loose.length > 0 && (
        <Stage
          popups={loose}
          onClose={shut}
          height={`(100dvh - ${String(frame.top)}px)`}
          className="fixed inset-0 z-30 print:hidden"
          style={frame}
          bars={{ BAR_TOP: aboveBar, BAR_BOTTOM: belowBar }}
        />
      )}
      {seen
        .filter((p) => p.backdrop)
        .map((p) => (
          <Modal key={p.id} popup={p} onClose={() => shut(p)} />
        ))}
    </>
  );
}

/** Con el fondo oscuro es una ventana del navegador: encierra el foco y se cierra con Escape o tocando fuera. */
function Modal({ popup, onClose }: { popup: Popup; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      data-aviso
      aria-label={popup.title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-transparent p-0 backdrop:bg-black/60"
    >
      <Stage
        popups={[popup]}
        modal
        onClose={onClose}
        height="100dvh"
        className="absolute inset-0"
      />
    </dialog>
  );
}

function EscapeKey({ onPress }: { onPress: () => void }) {
  const press = useRef(onPress);
  useEffect(() => {
    press.current = onPress;
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      // Una ventana o un menú abiertos la usan primero
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('dialog[open]')
      )
        press.current();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  return null;
}

/** Espera a que toque mostrarlo: pasan los segundos, se baja lo suficiente o el puntero sale por arriba. */
function Trigger({ popup, onReady }: { popup: Popup; onReady: () => void }) {
  const go = useRef(onReady);
  useEffect(() => {
    go.current = onReady;
  });
  const { trigger, trigger_at: at } = popup;
  useEffect(() => {
    if (trigger === 'LOAD') {
      const timer = setTimeout(() => go.current(), at * 1000);
      return () => clearTimeout(timer);
    }
    if (trigger === 'SCROLL') {
      const scrolled = () => {
        const { scrollHeight, clientHeight } = document.documentElement;
        const all = scrollHeight - clientHeight;
        if (all > 0 && (window.scrollY / all) * 100 >= at) go.current();
      };
      window.addEventListener('scroll', scrolled, { passive: true });
      return () => window.removeEventListener('scroll', scrolled);
    }
    const left = (event: MouseEvent) => {
      if (event.relatedTarget === null && event.clientY <= 0) go.current();
    };
    document.addEventListener('mouseout', left);
    return () => document.removeEventListener('mouseout', left);
  }, [trigger, at]);
  return null;
}

/** El encabezado y el menú de quien ingresó: un aviso nunca los tapa. Donde no hay, la pantalla entera. */
const header = () => document.querySelector('header.bar');
function useFrame(): { top: number; left: number } {
  const [top = 0, left = 0] = useSyncExternalStore(
    (listener) => {
      window.addEventListener('resize', listener);
      return () => window.removeEventListener('resize', listener);
    },
    () =>
      [
        Math.max(0, header()?.getBoundingClientRect().bottom ?? 0),
        Math.max(0, document.getElementById('contenido')?.getBoundingClientRect().left ?? 0),
      ]
        .map(Math.round)
        .join(),
  )
    .split(',')
    .map(Number);
  return { top, left };
}

/** La página se corre lo que mide la barra: lo de arriba y lo último de abajo se siguen viendo. */
const reserve = (side: 'paddingTop' | 'paddingBottom') => (bar: HTMLDivElement | null) => {
  const page = header() ? document.getElementById('contenido') : document.body;
  if (!bar || !page) return;
  const set = () => {
    page.style[side] = `${String(bar.offsetHeight)}px`;
  };
  set();
  const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
  watch?.observe(bar);
  return () => {
    watch?.disconnect();
    page.style[side] = '';
  };
};
const aboveBar = reserve('paddingTop');
const belowBar = reserve('paddingBottom');
