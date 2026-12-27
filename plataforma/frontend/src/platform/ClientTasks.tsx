import { useState } from 'react';

import { briefDay, dayOf } from '../dates';
import { Form } from '../leads/Form';
import { asApiError } from '../http';
import { Rows } from '../leads/Parts';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type ClientCard, clientsApi, type Task } from './clientsApi';
import { clientsTexts } from './clientsTexts';

const t = clientsTexts.task;

export const tomorrow = () => dayOf(new Date(Date.now() + 86_400_000));

/** Una casilla para marcarla, su nombre y para cuándo es. */
export function TaskLine({
  task,
  busy,
  detail,
  onToggle,
}: {
  task: Task;
  busy: boolean;
  detail?: string;
  onToggle: () => void;
}) {
  const late = !task.done && task.on < dayOf();
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="checkbox"
        aria-label={task.done ? t.undone(task.title) : t.done(task.title)}
        className="accent-brand mt-1 size-5.5 shrink-0"
        checked={task.done}
        disabled={busy}
        onChange={onToggle}
      />
      <span className="grid min-w-0">
        <b className={`break-words ${task.done ? 'text-muted font-normal line-through' : ''}`}>
          {task.title}
        </b>
        <span className="text-muted break-words">
          {detail && `${detail}, `}
          <span className={late ? 'text-bad font-semibold' : ''}>
            {briefDay(task.on)}
            {task.time && ` ${task.time}`}
          </span>
        </span>
      </span>
    </label>
  );
}

export function ClientTasks({
  client,
  onSaved,
}: {
  client: ClientCard;
  onSaved: (next: ClientCard) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = async (task: Task) => {
    setBusy(true);
    setProblem(null);
    try {
      onSaved(await clientsApi.task(client.id, task.id, { done: !task.done }));
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setBusy(false);
  };
  return (
    <>
      {problem && <Notice>{problem}</Notice>}
      <Rows
        items={client.tasks}
        none={t.none}
        add={t.add}
        nameOf={(k) => k.title}
        show={(k) => <TaskLine task={k} busy={busy} onToggle={() => void toggle(k)} />}
        form={(task, onClose) => (
          <TaskForm client={client.id} task={task} onSaved={onSaved} onClose={onClose} />
        )}
        remove={async (k) => onSaved(await clientsApi.drop(client.id, 'tasks', k.id))}
      />
    </>
  );
}

export function TaskForm({
  client,
  choices,
  task = null,
  onSaved,
  onClose,
}: {
  /** Nulo: se elige aquí. */
  client: string | null;
  choices?: { id: string; name: string }[];
  task?: Task | null;
  onSaved: (next: ClientCard) => void;
  onClose: () => void;
}) {
  const [whose, setWhose] = useState(client ?? '');
  const [title, setTitle] = useState(task?.title ?? '');
  const [on, setOn] = useState(task?.on ?? tomorrow);
  const [time, setTime] = useState(task?.time ?? '');
  const [missing, setMissing] = useState(false);
  const form = useSubmit(async () => {
    setMissing(whose === '');
    if (whose === '') return;
    onSaved(
      await clientsApi.task(whose, task?.id ?? null, {
        title,
        due_on: on,
        due_time: time || null,
      }),
    );
    onClose();
  });
  return (
    <Form title={task ? t.edit : t.new} action={t.save} form={form} onClose={onClose}>
      {client === null && (
        <Select
          label={t.client}
          options={{
            '': t.choose,
            ...Object.fromEntries((choices ?? []).map((c) => [c.id, c.name])),
          }}
          value={whose}
          error={missing && whose === '' ? t.choose : undefined}
          onChange={(e) => setWhose(e.target.value)}
        />
      )}
      <Field
        label={t.what}
        value={title}
        maxLength={160}
        error={form.fields.title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={t.day}
          type="date"
          value={on}
          error={form.fields.due_on}
          onChange={(e) => setOn(e.target.value)}
        />
        <Field
          label={t.time}
          type="time"
          value={time}
          error={form.fields.due_time}
          onChange={(e) => setTime(e.target.value)}
        />
      </div>
    </Form>
  );
}
