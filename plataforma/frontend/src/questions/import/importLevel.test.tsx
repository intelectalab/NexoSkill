import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import type { Bank, Imported, ReadyQuestion } from '../api';
import { noChoices, Review } from './Review';
import type { Settings, Source } from './sources';

afterEach(cleanup);

const question = (number: number, level: number | null): ReadyQuestion => ({
  number,
  line: null,
  name: `Pregunta ${String(number)}`,
  kind: 'single',
  topic: 'Álgebra',
  level,
  notes: [],
  before: '',
  kept: [],
  images: 0,
  traits: [],
  print: String(number),
  shown: { stem: '', case: '', explanation: '', lines: [] },
  preview: null,
});
const save = vi.fn();

function Page({ levels }: { levels: (number | null)[] }) {
  const [settings, setSettings] = useState<Settings>({
    topic: '',
    level: '',
    publish: false,
    places: {},
    repeated: 'ask',
  });
  const result: Imported = {
    saved: false,
    ready: levels.map((level, i) => question(i + 1, level)),
    errors: [],
    repeated: 0,
    repeats: [],
    replaced: 0,
    new_topics: [],
    images: 0,
  };
  const source: Source = { id: 1, file: new File([], 'a'), state: 'read', result, problem: null };
  return (
    <Review
      bank={{ topics: [] } as unknown as Bank}
      sources={[source]}
      busy={null}
      saved={null}
      onUndone={() => undefined}
      settings={settings}
      onSettings={setSettings}
      choices={noChoices}
      onChoices={() => undefined}
      exams={null}
      fixed={new Set()}
      onFix={() => undefined}
      onSave={() => save(settings.level)}
      onDrafts={undefined}
      onClear={() => undefined}
    />
  );
}
const level = () => screen.getByRole('combobox', { name: /Nivel de las que no lo traen/ });
const warning = /Ninguna de estas 2 preguntas trae nivel. Los archivos de Moodle nunca lo traen./;

it('si ninguna trae nivel lo dice antes de guardar, con el nivel a la vista y sin elegir', async () => {
  render(<Page levels={[null, null]} />);
  expect(screen.getByText(warning)).toBeVisible();
  expect(level()).toBeVisible();
  expect(level()).toHaveDisplayValue('Sin nivel');
  expect(screen.getByText(/no aparece en «Practicar por niveles» ni en los retos/)).toBeVisible();
  // Guardar sin nivel sigue valiendo, sin preguntar nada más
  await userEvent.click(screen.getByRole('button', { name: /^Guardar/ }));
  expect(save).toHaveBeenLastCalledWith('');
  await userEvent.selectOptions(level(), '3');
  await userEvent.click(screen.getByRole('button', { name: /^Guardar/ }));
  expect(save).toHaveBeenLastCalledWith('3');
});

it('con una sola que lo traiga no avisa, y el nivel sigue a la vista', () => {
  render(<Page levels={[null, 2]} />);
  expect(screen.queryByText(/trae nivel/)).toBeNull();
  expect(level()).toHaveDisplayValue('Sin nivel');
});
