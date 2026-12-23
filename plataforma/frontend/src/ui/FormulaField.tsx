import { type InputHTMLAttributes, type ReactNode, useRef, useState } from 'react';

import { Field } from './Field';
import { Formula } from './Formula';
import { readLine } from './readFormula';

const t = {
  keys: 'Símbolos',
  more: 'Más símbolos',
  less: 'Menos símbolos',
  reads: 'Se lee así:',
};

/** Qué se ve, cómo se llama y qué escribe. «|» es donde queda el cursor. */
type Key = [face: ReactNode, name: string, writes: string];
const basic: Key[] = [
  ['x²', 'Al cuadrado', '^2'],
  ['xⁿ', 'Elevado a', '^(|)'],
  ['√', 'Raíz cuadrada', 'sqrt(|)'],
  ['a⁄b', 'Fracción', '(|)/()'],
  ['( )', 'Paréntesis', '(|)'],
  ['·', 'Por', '*'],
  ['π', 'Pi', 'pi'],
];
const more: Key[] = [
  ['eⁿ', 'e elevado a', 'e^(|)'],
  ['ln', 'Logaritmo natural', 'ln(|)'],
  ['log', 'Logaritmo decimal', 'log(|)'],
  ['sen', 'Seno', 'sen(|)'],
  ['cos', 'Coseno', 'cos(|)'],
  ['tan', 'Tangente', 'tan(|)'],
  ['|x|', 'Valor absoluto', 'abs(|)'],
];

/** Escribe un símbolo donde está el cursor. Lo que estaba seleccionado queda dentro. */
function write(input: HTMLInputElement, writes: string): [text: string, caret: number] {
  const from = input.selectionStart ?? input.value.length;
  const to = input.selectionEnd ?? from;
  const inside = input.value.slice(from, to);
  const [before = '', after = ''] = writes.split('|');
  const text = `${input.value.slice(0, from)}${before}${writes.includes('|') ? inside : ''}${after}${input.value.slice(to)}`;
  return [text, from + before.length + (writes.includes('|') ? inside.length : 0)];
}

/** Un campo que escribe fórmulas: con teclado normal, o con los botones, y se ve dibujada al instante. */
export function FormulaField({
  value,
  onValue,
  onKeys,
  compact = false,
  drawn = true,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  suffix?: ReactNode;
  value: string;
  onValue: (next: string) => void;
  /** Otros botones, como «±» o «=». */
  onKeys?: Key[];
  /** Los botones solo mientras se escribe en este campo: para listas de renglones. */
  compact?: boolean;
  /** Mostrar cómo se lee. No en un intervalo: «(1,2)» parecería un decimal. */
  drawn?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [inside, setInside] = useState(false);
  const isDrawn = drawn && /[\^/*(]|sqrt|pi/.test(value) && readLine(value) !== null;

  const press = (writes: string) => {
    const input = box.current?.querySelector('input');
    if (!input) return;
    const [text, caret] = write(input, writes);
    if (props.maxLength !== undefined && text.length > props.maxLength) return;
    onValue(text);
    // Después de que React escriba el texto nuevo
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  };

  return (
    <div
      ref={box}
      className="grid gap-2"
      onFocus={() => setInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInside(false);
      }}
    >
      <Field
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
        {...props}
        value={value}
        onChange={(e) => onValue(e.target.value)}
      />
      {isDrawn && (
        <p className="text-muted flex flex-wrap items-center gap-x-2">
          {t.reads}
          <span className="text-ink overflow-x-auto overflow-y-hidden px-1 py-2 text-xl">
            <Formula text={value} />
          </span>
        </p>
      )}
      {!props.disabled && (!compact || inside) && (
        <div role="group" aria-label={t.keys} className="flex flex-wrap gap-1.5">
          {[...basic, ...(onKeys ?? []), ...(open ? more : [])].map(([face, name, writes]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              // Sin esto, el campo pierde el cursor antes de escribir
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => press(writes)}
              className="border-line hover:bg-soft min-h-11 min-w-11 rounded-lg border px-2 text-lg"
            >
              {face}
            </button>
          ))}
          <button
            type="button"
            aria-expanded={open}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setOpen(!open)}
            className="text-brand-ink min-h-11 px-2 font-semibold"
          >
            {open ? t.less : t.more}
          </button>
        </div>
      )}
    </div>
  );
}
