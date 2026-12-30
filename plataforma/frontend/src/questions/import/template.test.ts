import { afterEach, expect, it, vi } from 'vitest';

import { kinds } from '../kinds';
import type { AnyKind } from '../kinds/define';
import { takeAll } from '../takeOut';
import { hasTemplate, kindTemplate } from './template';

const kindOf = (code: string) => kinds[code] as AnyKind;
const reply = (data: unknown) =>
  new Response(JSON.stringify({ data }), { headers: { 'Content-Type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());

interface Template {
  format: string;
  instructions: string[];
  fields: Record<string, string>;
  rules: string[];
  questions: { kind: string; stem: string; content: unknown }[];
  files?: Record<string, { data: string }>;
}
const rules = {
  fields: { 'stages[].text': 'obligatorio, texto' },
  rules: ['stages: Escribe de 2 a 8 etapas.'],
};

it('la plantilla de un tipo lleva sus campos, sus reglas y el ejemplo del editor', async () => {
  const asked = vi.fn<(url: string) => Promise<Response>>(() => Promise.resolve(reply(rules)));
  vi.stubGlobal('fetch', asked);
  const made = JSON.parse(await kindTemplate('multi_stage', kindOf('multi_stage'))) as Template;
  expect(asked.mock.calls[0]?.[0]).toContain('/questions/kinds/multi_stage/rules');
  expect(made.format).toBe('nexoskill-preguntas');
  expect(made.instructions.join(' ')).toContain('multi_stage');
  expect(made.fields['content.stages[].text']).toBe('obligatorio, texto');
  expect(made.rules).toContain('content.stages: Escribe de 2 a 8 etapas.');
  const { sample } = kindOf('multi_stage');
  expect(made.questions).toEqual([{ kind: 'multi_stage', ...sample }]);
  expect(made.files).toBeUndefined();
});

it('los dibujos del ejemplo van dentro, una vez cada uno, y ningún tipo nombra algo que solo existe aquí', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(reply(rules))),
  );
  let pictures = 0;
  for (const [code, kind] of Object.entries(kinds)) {
    if (!hasTemplate(kind)) continue;
    const text = await kindTemplate(code, kind, () => Promise.resolve('AAAA'));
    expect(text).not.toMatch(/00000000-0000/);
    const files = Object.keys((JSON.parse(text) as Template).files ?? {});
    pictures += files.length;
    for (const name of files) expect(text).toContain(`"file": "${name}"`);
  }
  expect(pictures).toBeGreaterThan(5);
  // Un audio no se escribe
  expect(
    Object.entries(kinds)
      .filter(([, kind]) => !hasTemplate(kind))
      .map(([code]) => code),
  ).toEqual(['audio_single', 'dictation', 'audio_dialog']);
});

it('un banco grande baja en varios archivos y se dice cuántas salieron en total', async () => {
  const part = (name: string, count: number, next: number | null) =>
    reply({ name, text: '{}', count, left_out: { hotspot: 1 }, next });
  const asked = vi
    .fn()
    .mockResolvedValueOnce(part('a.json', 500, 501))
    .mockResolvedValueOnce(part('b.json', 20, null));
  vi.stubGlobal('fetch', asked);
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => undefined;
  expect(await takeAll('b', 'json')).toEqual({ count: 520, left_out: { hotspot: 2 }, files: 2 });
  expect(asked.mock.calls[1]?.[0]).toContain('format=json&from=501');
});
