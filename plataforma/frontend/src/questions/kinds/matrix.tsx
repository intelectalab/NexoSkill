import { Grid3x3 } from 'lucide-react';

import { Formula } from '../../ui/Formula';
import { More } from '../../ui/More';
import { Select } from '../../ui/Select';
import { texts } from '../texts';
import { ComplexCheck } from './choices';
import { define, removeAt, replaceAt, under } from './define';
import { MistakesMore, type WithMistakes } from './mistakes';
import { Rows } from './rows';
import { fixed, VariablesForm, type Varied } from './variables';

const t = texts.matrix;

type Cells = string[][];
type Operation = keyof typeof t.operations;

/** Se responden con un número, no con casillas. */
const isNumber = (operation: Operation) => operation === 'determinant' || operation === 'rank';

const blank = (rows: number, columns: number): Cells =>
  Array.from({ length: rows }, () => Array.from({ length: columns }, () => ''));
const resized = (cells: Cells, rows: number, columns: number): Cells =>
  blank(rows, columns).map((row, r) => row.map((_, c) => cells[r]?.[c] ?? ''));

/** Los corchetes de una matriz, alrededor de sus casillas. */
const frame = 'border-ink inline-grid gap-2 rounded-md border-x-2 px-2 py-1';

function Inputs({
  cells,
  onChange,
  disabled = false,
  errors = {},
  name = t.cell,
}: {
  cells: Cells;
  /** Cómo se llama cada casilla para quien no la ve. */
  name?: (row: number, column: number) => string;
  onChange: (next: Cells) => void;
  disabled?: boolean;
  errors?: Record<string, string>;
}) {
  const columns = cells[0]?.length ?? 1;
  return (
    <div className="overflow-x-auto p-1">
      <div className={frame} style={{ gridTemplateColumns: `repeat(${String(columns)}, auto)` }}>
        {cells.flatMap((row, r) =>
          row.map((text, c) => (
            <input
              key={`${String(r)} ${String(c)}`}
              aria-label={name(r + 1, c + 1)}
              aria-invalid={errors[`${String(r)}.${String(c)}`] ? true : undefined}
              value={text}
              maxLength={40}
              autoComplete="off"
              autoCapitalize="none"
              disabled={disabled}
              onChange={(e) => onChange(replaceAt(cells, r, replaceAt(row, c, e.target.value)))}
              className={`bg-surface h-12 w-16 rounded-lg border text-center text-lg sm:w-20 ${errors[`${String(r)}.${String(c)}`] ? 'border-bad' : 'border-muted'}`}
            />
          )),
        )}
      </div>
    </div>
  );
}

/** Con `augmented`, una línea separa la última columna: los resultados de cada ecuación. */
function Shown({ cells, augmented = false }: { cells: Cells; augmented?: boolean }) {
  return (
    <span
      className={`${frame} text-lg`}
      style={{ gridTemplateColumns: `repeat(${String(cells[0]?.length ?? 1)}, auto)` }}
    >
      {cells.flatMap((row, r) =>
        row.map((text, c) => (
          <span
            key={`${String(r)} ${String(c)}`}
            className={`min-w-8 px-1 py-1 text-center ${augmented && row.length > 1 && c === row.length - 1 ? 'border-line border-l-2' : ''}`}
          >
            <Formula text={text} />
          </span>
        )),
      )}
    </span>
  );
}

function Editor({
  cells,
  onChange,
  errors,
}: {
  cells: Cells;
  onChange: (next: Cells) => void;
  errors: Record<string, string>;
}) {
  const [rows, columns] = [cells.length, cells[0]?.length ?? 1];
  const sizes = { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6' };
  const problem = errors[''] ?? Object.values(errors)[0];
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap gap-3">
        <Select
          label={t.rows}
          options={sizes}
          value={rows}
          onChange={(e) => onChange(resized(cells, Number(e.target.value), columns))}
        />
        <Select
          label={t.columns}
          options={sizes}
          value={columns}
          onChange={(e) => onChange(resized(cells, rows, Number(e.target.value)))}
        />
      </div>
      <Inputs cells={cells} onChange={onChange} errors={errors} />
      {problem && <p className="text-bad font-semibold">{problem}</p>}
    </div>
  );
}

/** Los errores de una matriz: «.0.1» es una casilla y «» es la matriz entera. */
const errorsOf = (errors: Record<string, string>, at: string) =>
  Object.fromEntries(
    Object.entries(under(errors, at)).map(([name, text]) => [name.replace(/^\./, ''), text]),
  );

export const matrix = define<
  Varied &
    WithMistakes & {
      operation: Operation;
      given: { cells: Cells }[];
      result: Cells;
      complex?: boolean;
    },
  { rows: number; columns: number; given: Cells[]; operation: Operation; complex?: boolean },
  { cells: Cells },
  { cells: Cells }
>({
  name: 'Matriz',
  detail: 'Operaciones, determinante, rango y sistemas de ecuaciones',
  icon: Grid3x3,
  empty: {
    ...fixed,
    operation: 'multiply',
    given: [{ cells: blank(2, 2) }, { cells: blank(2, 2) }],
    result: blank(2, 2),
  },
  sample: {
    stem: 'Multiplica las matrices.',
    hint: 'Cada casilla es una fila de A por una columna de B.',
    explanation:
      'La primera casilla es la fila 1 de A por la columna 1 de B: `{a}*1 + 2*3 = {a+6}`. Las demás salen igual.',
    content: {
      variables: [{ name: 'a', from: 2, to: 9, step: 1 }],
      rules: '',
      operation: 'multiply',
      given: [
        {
          cells: [
            ['a', '2'],
            ['0', '1'],
          ],
        },
        {
          cells: [
            ['1', '4'],
            ['3', '-1'],
          ],
        },
      ],
      result: blank(2, 2),
    },
  },
  Form: ({ value, onChange, errors }) => (
    <>
      <div className="sm:max-w-xs">
        <Select
          label={t.operation}
          hint={t.hints[value.operation]}
          options={t.operations}
          value={value.operation}
          onChange={(e) => onChange({ ...value, operation: e.target.value as Operation })}
          error={errors.operation}
        />
      </div>
      <Rows
        label={t.given}
        hint={t.givenHint}
        error={errors.given}
        count={value.given.length}
        min={0}
        max={3}
        add={t.add}
        onAdd={() => onChange({ ...value, given: [...value.given, { cells: blank(2, 2) }] })}
        onRemove={(i) => onChange({ ...value, given: removeAt(value.given, i) })}
      >
        {(i) => (
          <div role="group" aria-label={t.matrix(i)} className="grid grid-cols-1 gap-2">
            <p className="font-semibold">{t.matrix(i)}</p>
            <Editor
              cells={value.given[i]?.cells ?? blank(2, 2)}
              onChange={(cells) =>
                onChange({ ...value, given: replaceAt(value.given, i, { cells }) })
              }
              errors={errorsOf(errors, `given.${String(i)}.cells`)}
            />
          </div>
        )}
      </Rows>
      {value.operation === 'own' && (
        <fieldset className="grid gap-3">
          <legend className="mb-1 font-semibold">{t.result}</legend>
          <Editor
            cells={value.result}
            onChange={(result) => onChange({ ...value, result })}
            errors={errorsOf(errors, 'result')}
          />
        </fieldset>
      )}
      <VariablesForm
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
        errors={errors}
      />
      <MistakesMore
        hint={texts.typical.wrongMatrixHint}
        value={value.wrong}
        onChange={(change) => onChange({ ...value, ...change })}
        errors={errors}
      />
      <More used={value.complex ?? false}>
        <ComplexCheck
          value={value.complex}
          hint={texts.choices.complexCells}
          onChange={(complex) => onChange({ ...value, complex })}
        />
      </More>
    </>
  ),
  Answer: ({ prompt, value, onChange, disabled }) => (
    <div className="grid grid-cols-1 gap-5">
      {prompt.given.length > 0 && (
        <ul className="flex flex-wrap items-center gap-x-8 gap-y-4 overflow-x-auto">
          {prompt.given.map((cells, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="shrink-0 text-lg font-semibold">{t.name(i)} =</span>
              <Shown cells={cells} augmented={prompt.operation === 'solve' && i === 0} />
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-semibold">{t.signs[prompt.operation]} =</span>
        {isNumber(prompt.operation) ? (
          <input
            aria-label={t.number}
            value={value?.cells[0]?.[0] ?? ''}
            maxLength={40}
            autoComplete="off"
            autoCapitalize="none"
            disabled={disabled}
            onChange={(e) => onChange({ cells: [[e.target.value]] })}
            className="bg-surface border-muted h-12 w-40 rounded-xl border px-4 text-xl font-semibold"
          />
        ) : (
          <Inputs
            cells={value?.cells ?? blank(prompt.rows, prompt.columns)}
            disabled={disabled}
            onChange={(cells) => onChange({ cells })}
            {...(prompt.operation === 'solve' && { name: (row: number) => t.unknown(row) })}
          />
        )}
      </div>
      {!disabled && (
        <p className="text-muted">
          {prompt.operation === 'solve' && `${t.unknowns} `}
          {prompt.complex ? t.helpComplex : t.help}
        </p>
      )}
    </div>
  ),
  ready: (_, value) => value.cells.every((row) => row.every((text) => text.trim() !== '')),
  Solution: ({ prompt, solution }) =>
    isNumber(prompt.operation) ? (
      <p className="text-xl font-semibold">
        <Formula text={solution.cells[0]?.[0] ?? ''} />
      </p>
    ) : (
      <div className="overflow-x-auto">
        <Shown cells={solution.cells} />
      </div>
    ),
});
