import { type ReactNode, useLayoutEffect, useRef } from 'react';

const ROW = 8;
const GAP = 16;
const widths = { 1: '', 2: 'md:col-span-2', 3: 'col-span-full' };

/** Las cajas del panel, a tres columnas, o a dos si son pocas. Cada una ocupa lo que mide, para que no queden huecos bajo las cortas. */
export function Board({ halves = false, children }: { halves?: boolean; children: ReactNode }) {
  return (
    <div
      className={`grid auto-rows-[8px] grid-flow-row-dense grid-cols-1 items-start gap-x-4 md:grid-cols-2 ${halves ? '' : 'xl:grid-cols-3'}`}
    >
      {children}
    </div>
  );
}

export function Box({
  title,
  wide = 1,
  children,
}: {
  title: string;
  wide?: 1 | 2 | 3;
  children: ReactNode;
}) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const fit = () => {
      const rows = Math.ceil((element.getBoundingClientRect().height + GAP) / ROW);
      element.style.gridRowEnd = `span ${String(rows)}`;
    };
    fit();
    // Crece cuando llegan los datos o cambia el ancho
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <section
      ref={box}
      className={`border-box-line bg-box grid min-w-0 content-start gap-3 rounded-2xl border px-5 py-4.5 ${widths[wide]}`}
    >
      <h2 className="text-xl leading-tight font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Un renglón: lo principal, su detalle debajo y, si hace falta, algo que hacer. */
export function Row({
  title,
  detail,
  children,
}: {
  title: ReactNode;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <li className="border-line flex flex-wrap items-center justify-between gap-x-3.5 gap-y-2 border-t py-2.5 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-[1_1_10rem] break-words">
        <b className="font-bold">{title}</b>
        <p className="text-muted text-[0.9375rem] first-letter:uppercase">{detail}</p>
      </div>
      {children}
    </li>
  );
}
