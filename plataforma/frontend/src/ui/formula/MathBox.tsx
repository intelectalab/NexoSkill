import 'mathlive/fonts.css';

import { MathfieldElement } from 'mathlive';
import { useEffect, useRef } from 'react';

import { tidyLatex } from './toLatex';

// Las letras vienen en la hoja de estilos, desde el propio sitio; sin sonidos
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;
MathfieldElement.locale = 'es';

/** Lo que se escribe con el teclado y se vuelve un signo. Pocas: una palabra cualquiera no se transforma sola. */
const SHORTCUTS = {
  sqrt: '\\sqrt{#?}',
  raiz: '\\sqrt{#?}',
  pi: '\\pi',
  sen: '\\operatorname{sen}',
  sin: '\\sin',
  cos: '\\cos',
  tan: '\\tan',
  arcsin: '\\arcsin',
  arccos: '\\arccos',
  arctan: '\\arctan',
  sinh: '\\sinh',
  cosh: '\\cosh',
  tanh: '\\tanh',
  asinh: '\\operatorname{asinh}',
  acosh: '\\operatorname{acosh}',
  atanh: '\\operatorname{atanh}',
  floor: '\\lfloor #?\\rfloor',
  ceil: '\\lceil #?\\rceil',
  ln: '\\ln',
  log: '\\log',
  '*': '\\cdot',
  '<=': '\\le',
  '>=': '\\ge',
  '!=': '\\ne',
  '+-': '\\pm',
};

export interface MathHandle {
  insert: (latex: string) => void;
  focus: () => void;
}
export interface MathBoxProps {
  /** LaTeX, sin \( \) */
  value: string;
  onChange: (latex: string) => void;
  onReady: (handle: MathHandle) => void;
  onKeyDown?: ((e: KeyboardEvent) => void) | undefined;
  autoFocus?: boolean;
  labelledBy: string;
  describedBy?: string | undefined;
  invalid?: boolean;
}

/** Una casilla donde la fórmula se ve mientras se escribe. Pesa: solo se pide con import(). */
export default function MathBox({ value, ...props }: MathBoxProps) {
  const holder = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  const told = useRef(value);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const box = holder.current;
    if (!box) return;
    const math = new MathfieldElement();
    field.current = math;
    math.className = 'math-box';
    math.setAttribute('aria-labelledby', latest.current.labelledBy);
    // Dentro de su propia sombra no se llega a otro elemento: el nombre se copia
    const name = document.getElementById(latest.current.labelledBy)?.textContent ?? '';
    math.setAttribute('aria-label', name);
    // En pantalla táctil, su teclado en lugar del del equipo: nunca los dos
    math.mathVirtualKeyboardPolicy = window.matchMedia('(pointer: coarse)').matches
      ? 'auto'
      : 'manual';
    math.onfocus = () => {
      window.mathVirtualKeyboard.container = box.closest('dialog') ?? document.body;
    };
    box.append(math);
    math.menuItems = [];
    math.inlineShortcuts = SHORTCUTS;
    math.macros = {
      ...math.macros,
      var: { args: 1, def: '{\\mathbf{#1}}', captureSelection: true },
    };
    math.value = told.current;
    math.addEventListener('input', () => {
      const next = tidyLatex(math.value);
      if (next === told.current) return;
      told.current = next;
      latest.current.onChange(next);
    });
    math.addEventListener('keydown', (e) => latest.current.onKeyDown?.(e), true);
    const handle: MathHandle = {
      focus: () => math.focus(),
      insert: (latex) =>
        math.insert(latex, {
          focus: true,
          selectionMode: latex.includes('#') ? 'placeholder' : 'after',
        }),
    };
    latest.current.onReady(handle);
    if (latest.current.autoFocus) math.focus();

    // Su teclado sale desde abajo: el campo queda a la vista, por encima
    const keyboard = window.mathVirtualKeyboard;
    const makeRoom = () => {
      const high = keyboard.boundingRect.height;
      const scroller = box.closest('dialog') ?? document.body;
      scroller.style.paddingBottom = keyboard.visible ? `${String(high + 16)}px` : '';
      if (keyboard.visible && math.hasFocus())
        box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    keyboard.addEventListener('geometrychange', makeRoom);
    return () => {
      keyboard.removeEventListener('geometrychange', makeRoom);
      if (math.hasFocus()) keyboard.hide();
      (box.closest('dialog') ?? document.body).style.paddingBottom = '';
      math.remove();
      field.current = null;
    };
  }, []);

  // Lo que cambió desde afuera
  useEffect(() => {
    if (value === told.current || !field.current) return;
    told.current = value;
    field.current.value = value;
  }, [value]);
  useEffect(() => {
    field.current?.setAttribute('aria-invalid', String(props.invalid ?? false));
    if (props.describedBy) field.current?.setAttribute('aria-describedby', props.describedBy);
  }, [props.invalid, props.describedBy]);

  return (
    <div
      ref={holder}
      className={`bg-surface min-w-0 overflow-x-auto rounded-xl border ${props.invalid ? 'border-bad' : 'border-muted'} focus-within:outline-brand-ink focus-within:outline-2`}
    />
  );
}
