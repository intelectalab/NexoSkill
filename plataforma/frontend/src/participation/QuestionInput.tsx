import { Star } from 'lucide-react';
import { useId, useState } from 'react';

import type { FileInfo } from '../files';
import { Check } from '../ui/Check';
import { RichText } from '../ui/RichText';
import type { AskedQuestion, Room, SurveyAnswer } from './api';
import { Attach } from './common';
import { numbers, range } from './surveyFlow';
import { texts } from './texts';

const t = texts.survey;
const field = 'bg-surface min-h-12 w-full min-w-0 rounded-xl border px-4';

/** Una pregunta de encuesta, con la forma de responderla que le toca. */
export function QuestionInput({
  q,
  value,
  onChange,
  error,
  room,
  files = [],
  onBusy = () => undefined,
}: {
  q: AskedQuestion;
  value: SurveyAnswer | undefined;
  onChange: (next: SurveyAnswer) => void;
  error?: string | undefined;
  /** Null en la vista previa: ahí no se sube nada. */
  room: Room | null;
  files?: FileInfo[];
  onBusy?: (busy: boolean) => void;
}) {
  const id = useId();
  const span = numbers[q.kind];
  const named = {
    'aria-labelledby': id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
  } as const;
  return (
    <div role="group" aria-labelledby={id} className="grid gap-2">
      <div id={id} className="font-semibold">
        <RichText text={q.text} />
        {!q.required && <span className="text-muted font-normal">{t.optional}</span>}
      </div>
      {q.kind === 'TEXT' ? (
        <textarea
          {...named}
          rows={4}
          maxLength={2000}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className={`${field} py-3 ${error ? 'border-bad' : 'border-muted'}`}
        />
      ) : q.kind === 'SHORT' || q.kind === 'DATE' ? (
        <input
          {...named}
          type={q.kind === 'DATE' ? 'date' : 'text'}
          maxLength={200}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          className={`${field} ${q.kind === 'DATE' ? 'max-w-xs' : ''} ${error ? 'border-bad' : 'border-muted'}`}
        />
      ) : q.kind === 'STARS' ? (
        <Stars name={id} value={value} onChange={onChange} />
      ) : span ? (
        <>
          <Numbers name={id} span={span} value={value} onChange={onChange} />
          <p className="text-muted">{q.kind === 'NPS' ? t.nps : t.scale}</p>
        </>
      ) : q.kind === 'TABLE' ? (
        <Table q={q} name={id} value={value} onChange={onChange} />
      ) : q.kind === 'ORDER' ? (
        <Order q={q} value={value} onChange={onChange} />
      ) : q.kind === 'FILE' ? (
        room === null ? (
          <p className="text-muted">{t.filePreview}</p>
        ) : (
          <Files room={room} start={files} onChange={onChange} onBusy={onBusy} />
        )
      ) : q.kind === 'MANY' ? (
        <div className="grid">
          {q.options.map((o) => {
            const many = Array.isArray(value) ? value : [];
            return (
              <Check
                key={o.id}
                checked={many.includes(o.id)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...many, o.id] : many.filter((x) => x !== o.id))
                }
              >
                {o.text}
              </Check>
            );
          })}
        </div>
      ) : (
        <div className="grid">
          {(q.kind === 'YESNO' ? t.yesNo : q.options).map((o) => (
            <label key={o.id} className="flex min-h-11 items-start gap-3">
              <input
                type="radio"
                name={id}
                checked={value === o.id}
                onChange={() => onChange(o.id)}
                className="accent-brand mt-0.5 size-6 shrink-0"
              />
              <span className="min-w-0 break-words">{o.text}</span>
            </label>
          ))}
        </div>
      )}
      {error && (
        <p id={`${id}-error`} className="text-bad font-semibold" aria-invalid="true">
          {error}
        </p>
      )}
    </div>
  );
}

interface Marks {
  name: string;
  value: SurveyAnswer | undefined;
  onChange: (next: SurveyAnswer) => void;
}

function Stars({ name, value, onChange }: Marks) {
  return (
    <div className="flex">
      {range([1, 5]).map((n) => (
        <label key={n} className="grid size-12 cursor-pointer place-items-center">
          <input
            type="radio"
            name={name}
            aria-label={t.stars(n)}
            checked={value === n}
            onChange={() => onChange(n)}
            className="peer sr-only"
          />
          <Star
            aria-hidden="true"
            className={`text-warn peer-focus-visible:outline-brand-ink size-9 rounded-md peer-focus-visible:outline-3 ${typeof value === 'number' && n <= value ? 'fill-current' : ''}`}
          />
        </label>
      ))}
    </div>
  );
}

function Numbers({
  name,
  span,
  value,
  onChange,
  label = (n) => String(n),
}: Marks & { span: [number, number]; label?: (n: number) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {range(span).map((n) => (
        <label key={n} className="relative">
          <input
            type="radio"
            name={name}
            aria-label={label(n)}
            checked={value === n}
            onChange={() => onChange(n)}
            className="peer sr-only"
          />
          <span className="border-muted peer-checked:bg-brand peer-checked:text-on-brand peer-checked:border-brand peer-focus-visible:outline-brand-ink grid size-11 cursor-pointer place-items-center rounded-lg border font-semibold tabular-nums peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2">
            {n}
          </span>
        </label>
      ))}
    </div>
  );
}

/** Cada afirmación con sus cinco números debajo o al lado: una tabla de verdad no cabe en un teléfono. */
function Table({ q, name, value, onChange }: Marks & { q: AskedQuestion }) {
  const marks = typeof value === 'object' && !Array.isArray(value) ? value : {};
  return (
    <>
      <p className="text-muted">{t.table}</p>
      <ul className="divide-line divide-y">
        {(q.rows ?? []).map((row) => (
          <li
            key={row.id}
            role="group"
            aria-label={row.text}
            className="grid items-center gap-2 py-3 sm:grid-cols-[1fr_auto]"
          >
            <span className="min-w-0 break-words">{row.text}</span>
            <Numbers
              name={`${name}-${row.id}`}
              span={[1, 5]}
              value={marks[row.id]}
              onChange={(n) => onChange({ ...marks, [row.id]: Number(n) })}
            />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Se tocan en orden, de la primera a la última. Sin arrastrar: sirve igual con teclado y en un teléfono. */
function Order({
  q,
  value,
  onChange,
}: {
  q: AskedQuestion;
  value: SurveyAnswer | undefined;
  onChange: (next: SurveyAnswer) => void;
}) {
  const [picked, setPicked] = useState<string[]>(Array.isArray(value) ? value : []);
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    // A medias no es una respuesta
    onChange(next.length === q.options.length ? next : []);
  };
  return (
    <>
      <p className="text-muted">{t.order}</p>
      <ul className="grid gap-2">
        {q.options.map((o) => {
          const place = picked.indexOf(o.id) + 1;
          return (
            <li key={o.id}>
              <button
                type="button"
                aria-pressed={place > 0}
                aria-label={place > 0 ? t.placed(o.text, place) : o.text}
                onClick={() => toggle(o.id)}
                className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left ${place > 0 ? 'border-brand-ink' : 'border-muted'}`}
              >
                <span
                  className={`grid size-8 shrink-0 place-items-center rounded-full font-bold tabular-nums ${place > 0 ? 'bg-brand text-on-brand' : 'bg-soft'}`}
                >
                  {place > 0 ? place : ''}
                </span>
                <span className="min-w-0 break-words">{o.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Files({
  room,
  start,
  onChange,
  onBusy,
}: {
  room: Room;
  start: FileInfo[];
  onChange: (next: SurveyAnswer) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [files, setFiles] = useState(start);
  return (
    <Attach
      room={room}
      files={files}
      max={3}
      label={t.file}
      onChange={(change) =>
        setFiles((now) => {
          const next = change(now);
          // Fuera de este dibujo: avisa después de cambiar la lista
          queueMicrotask(() => onChange(next.map((f) => f.id)));
          return next;
        })
      }
      onBusy={onBusy}
      error={undefined}
    />
  );
}
