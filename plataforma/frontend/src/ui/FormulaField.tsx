import { SquareRadical } from 'lucide-react';
import {
  type HTMLAttributes,
  type InputHTMLAttributes,
  type PointerEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { asApiError, request } from '../http';
import { Field } from './Field';
import { Formula } from './Formula';
import { Dialog } from './Dialog';
import { useMath } from './formula/load';
import type { MathHandle } from './formula/MathBox';
import { MathField } from './formula/MathField';
import { texts as visualTexts } from './formula/texts';
import { toLatex, unwrapLatex, wrapLatex } from './formula/toLatex';
import { VisualFormula } from './formula/VisualFormula';
import { readLine } from './readFormula';
import { Latex } from './RichText';

const t = {
  keys: 'Símbolos',
  more: 'Más símbolos',
  less: 'Menos símbolos',
  reads: 'Se lee así:',
};

/** Qué se ve, cómo se llama y qué escribe. «|» es donde queda el cursor. Al final, lo mismo en el editor visual. */
type Key = [face: ReactNode, name: string, writes: string, latex?: string];
const basic: Key[] = [
  ['x²', 'Al cuadrado', '^2', '#@^2'],
  ['xⁿ', 'Elevado a', '^(|)', '#@^{#?}'],
  ['√', 'Raíz cuadrada', 'sqrt(|)', '\\sqrt{#@}'],
  ['a⁄b', 'Fracción', '(|)/()', '\\frac{#@}{#?}'],
  ['( )', 'Paréntesis', '(|)', '\\left(#@\\right)'],
  ['·', 'Por', '*', '\\cdot'],
  ['π', 'Pi', 'pi', '\\pi'],
];
const more: Key[] = [
  ['eⁿ', 'e elevado a', 'e^(|)', 'e^{#?}'],
  ['ln', 'Logaritmo natural', 'ln(|)', '\\ln\\left(#@\\right)'],
  ['log', 'Logaritmo decimal', 'log(|)', '\\log\\left(#@\\right)'],
  ['sen', 'Seno', 'sen(|)', '\\operatorname{sen}\\left(#@\\right)'],
  ['cos', 'Coseno', 'cos(|)', '\\cos\\left(#@\\right)'],
  ['tan', 'Tangente', 'tan(|)', '\\tan\\left(#@\\right)'],
  ['|x|', 'Valor absoluto', 'abs(|)', '\\left|#@\\right|'],
  ['senh', 'Seno hiperbólico', 'sinh(|)', '\\sinh\\left(#@\\right)'],
  ['cosh', 'Coseno hiperbólico', 'cosh(|)', '\\cosh\\left(#@\\right)'],
  ['tanh', 'Tangente hiperbólica', 'tanh(|)', '\\tanh\\left(#@\\right)'],
  ['⌊x⌋', 'Redondear hacia abajo', 'floor(|)', '\\lfloor #@\\rfloor'],
  ['⌈x⌉', 'Redondear hacia arriba', 'ceil(|)', '\\lceil #@\\rceil'],
  ['n!', 'Factorial', 'factorial(|)', '\\left(#@\\right)!'],
  ['C(n,k)', 'Combinaciones', 'comb(|, )', '\\binom{#@}{#?}'],
  ['mod', 'Resto de la división', 'mod(|, )', '\\operatorname{mod}\\left(#@,#?\\right)'],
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

type Stroke = Pick<KeyboardEvent, 'key' | 'preventDefault'>;
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onKeyDown'> & {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  suffix?: ReactNode;
  value: string;
  onValue: (next: string) => void;
  onKeyDown?: (e: Stroke) => void;
  /** Otros botones, como «±» o «=». */
  onKeys?: Key[];
  /** Los botones solo mientras se escribe en este campo: para listas de renglones. */
  compact?: boolean;
  /** Mostrar cómo se lee. No en un intervalo: «(1,2)» parecería un decimal. */
  drawn?: boolean;
};

/** Dónde se escribe la respuesta: en su sitio, en una ventana, o un texto sin botones ni dibujo que den pistas de su forma. */
export type FieldPlace = 'inline' | 'window' | 'plain';

/** Cómo prefiere escribirlas quien usa este equipo. */
const HABIT = 'nexo:formulas';
const prefersText = () => {
  try {
    return localStorage.getItem(HABIT) === 'texto';
  } catch {
    return false;
  }
};
const prefer = (way: 'texto' | 'dibujo') => {
  try {
    localStorage.setItem(HABIT, way);
  } catch {
    // Sin dónde guardarlo, solo vale para esta vez
  }
};

/** La fórmula del editor visual, como texto. La convierte el servidor, igual que al corregir. */
const toLine = (latex: string) =>
  request<{ data: { line: string } }>('POST', '/formulas/line', { body: { latex } }).then(
    (r) => r.data.line,
  );

/**
 * Un campo que escribe fórmulas. Con `visual`, es la respuesta de un alumno: la fórmula se ve mientras se escribe y viaja
 * como \\( … \\); también se puede escribir como texto. Sin él, es texto, y el editor visual se abre en su ventana.
 */
export function FormulaField({
  visual: wantsVisual = false,
  place = 'inline',
  ...props
}: Props & { visual?: boolean; place?: FieldPlace | undefined }) {
  const { value, onValue, disabled = false } = props;
  const latex = unwrapLatex(value);
  // Lo que ya se armó en el editor visual se sigue viendo en él
  const visual = wantsVisual && (place === 'inline' || latex !== null);
  const [asText, setAsText] = useState(() => latex === null && (value !== '' || prefersText()));
  const [touched, setTouched] = useState(false);
  const wanted = visual && !disabled && !asText;
  const state = useMath(wanted);

  if (latex !== null && (disabled || !visual))
    return (
      <div className="grid gap-1">
        <p className="font-semibold">{props.label}</p>
        <p className="border-line min-h-12 overflow-x-auto overflow-y-hidden rounded-xl border px-4 py-2 text-xl">
          <Latex text={latex} />
        </p>
      </div>
    );
  if (place === 'plain') return <Plain {...props} value={latex === null ? value : ''} />;
  // Mientras llega se puede escribir como texto: si ya empezó, así se queda
  if (wanted && state === 'ready' && !(touched && latex === null))
    return (
      <Drawing
        {...props}
        latex={latex ?? toLatex(value) ?? ''}
        onText={() => {
          prefer('texto');
          setAsText(true);
          setTouched(true);
          if (latex === null) return;
          onValue('');
          toLine(latex).then(onValue, () => undefined);
        }}
      />
    );
  return (
    <Written
      {...props}
      windowed={place === 'window'}
      value={latex === null ? value : ''}
      onFocus={() => setTouched(true)}
      onVisual={
        visual && !disabled && state !== 'failed'
          ? () => {
              const next = toLatex(value);
              // Lo que no se entiende se queda como está
              if (value.trim() !== '' && next === null) return;
              prefer('dibujo');
              setAsText(false);
              setTouched(false);
              onValue(wrapLatex(next ?? ''));
            }
          : undefined
      }
    />
  );
}

/** Solo texto: ni botones ni cómo se lee, para no dar pistas. */
const Plain = ({ label, hint, error, value, onValue, disabled, className, maxLength }: Props) => (
  <Field
    label={label}
    hint={hint}
    error={error}
    value={value}
    disabled={disabled}
    className={className}
    maxLength={maxLength ?? 200}
    autoComplete="off"
    autoCapitalize="none"
    spellCheck={false}
    onChange={(e) => onValue(e.target.value)}
  />
);

const keyLook = 'border-line hover:bg-soft min-h-11 min-w-11 rounded-lg border px-2 text-lg';
const linkLook = 'text-brand-ink min-h-11 px-2 font-semibold';
/** Sin esto, el campo pierde el cursor antes de escribir. */
const stay = (e: PointerEvent) => e.preventDefault();

function Keys({
  others = [],
  onPress,
  children,
}: {
  others?: Key[] | undefined;
  onPress: (key: Key) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div role="group" aria-label={t.keys} className="flex flex-wrap gap-1.5">
      {[...basic, ...others, ...(open ? more : [])].map((key) => (
        <button
          key={key[1]}
          type="button"
          aria-label={key[1]}
          title={key[1]}
          onPointerDown={stay}
          onClick={() => onPress(key)}
          className={keyLook}
        >
          {key[0]}
        </button>
      ))}
      <button
        type="button"
        aria-expanded={open}
        onPointerDown={stay}
        onClick={() => setOpen(!open)}
        className={linkLook}
      >
        {open ? t.less : t.more}
      </button>
      {children}
    </div>
  );
}

/** Si el foco está dentro: los botones de una lista de renglones salen solo en el que se escribe. */
function useInside(): [boolean, HTMLAttributes<HTMLDivElement>] {
  const [inside, setInside] = useState(false);
  return [
    inside,
    {
      onFocus: () => setInside(true),
      onBlur: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInside(false);
      },
    },
  ];
}

function Drawing({
  latex,
  onText,
  label,
  hint,
  error,
  onValue,
  onKeyDown,
  onKeys,
  compact = false,
}: Props & { latex: string; onText: () => void }) {
  const id = useId();
  const math = useRef<MathHandle | null>(null);
  const [inside, watch] = useInside();
  return (
    <div className="grid min-w-0 gap-2" {...watch}>
      <p id={id} className="-mb-1 font-semibold">
        {label}
      </p>
      <MathField
        value={latex}
        labelledBy={id}
        describedBy={hint ? `${id}-hint` : undefined}
        invalid={Boolean(error)}
        onReady={(handle) => {
          math.current = handle;
        }}
        onChange={(next) => onValue(wrapLatex(next))}
        onKeyDown={(e) => {
          if (onKeyDown) onKeyDown(e);
          else if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLElement).closest('form')?.requestSubmit();
          }
        }}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-muted -mt-1">
          {hint}
        </p>
      )}
      {error && <p className="text-bad font-semibold">{error}</p>}
      {(!compact || inside) && (
        <Keys others={onKeys} onPress={(key) => math.current?.insert(key[3] ?? key[2])}>
          <button type="button" onPointerDown={stay} onClick={onText} className={linkLook}>
            {visualTexts.asText}
          </button>
        </Keys>
      )}
    </div>
  );
}

function Written({
  value,
  onValue,
  onKeys,
  compact = false,
  drawn = true,
  windowed = false,
  onVisual,
  onKeyDown,
  ...props
}: Props & { onVisual?: (() => void) | undefined; windowed?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [inside, watch] = useInside();
  const [editing, setEditing] = useState(false);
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
  /** Lo que ya está escrito se abre dibujado; si no se entiende, se corrige aquí. */
  const start = value.trim() === '' ? '' : toLatex(value);

  return (
    <div ref={box} className="grid gap-2" {...watch}>
      <Field
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
        {...props}
        {...(onKeyDown ? { onKeyDown } : {})}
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
        <Keys others={onKeys} onPress={(key) => press(key[2])}>
          {onVisual ? (
            <button type="button" onPointerDown={stay} onClick={onVisual} className={linkLook}>
              {visualTexts.asDrawing}
            </button>
          ) : (
            drawn &&
            (!onKeys || windowed) &&
            start !== null && (
              <button
                type="button"
                onPointerDown={stay}
                onClick={() => setEditing(true)}
                className={`${linkLook} flex items-center gap-1`}
              >
                <SquareRadical aria-hidden="true" className="size-5" /> {visualTexts.open}
              </button>
            )
          )}
        </Keys>
      )}
      {editing &&
        // Fuera del formulario que la contiene
        createPortal(
          <VisualFormula
            latex={start ?? ''}
            hint={visualTexts.saved}
            onClose={() => setEditing(false)}
            otherwise={
              <Dialog title={visualTexts.title} onClose={() => setEditing(false)}>
                <p role="alert">{visualTexts.failed}</p>
              </Dialog>
            }
            onDone={async (latex) => {
              try {
                onValue(await toLine(latex));
                setEditing(false);
                return null;
              } catch (e) {
                const problem = asApiError(e);
                return problem.fields.latex ?? problem.message;
              }
            }}
          />,
          document.body,
        )}
    </div>
  );
}
