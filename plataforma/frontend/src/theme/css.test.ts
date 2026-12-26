import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { brandVariables } from './brand';
import { accents, type Level, levels, NEUTRAL, palette } from './palette';

const css = readFileSync('src/index.css', 'utf8');

const names: Record<string, keyof typeof palette.light> = {
  page: 'page',
  surface: 'surface',
  soft: 'soft',
  ink: 'ink',
  muted: 'muted',
  line: 'line',
  ok: 'ok',
  'ok-soft': 'okSoft',
  bad: 'bad',
  'bad-soft': 'badSoft',
  warn: 'warn',
  'warn-soft': 'warnSoft',
  lock: 'lock',
  mark: 'mark',
  pen: 'pen',
};

it.each(Object.entries(names))('--color-%s es el mismo que se comprueba', (css_name, key) => {
  const found = new RegExp(
    `--color-${css_name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`,
  ).exec(css);
  expect(found?.slice(1)).toEqual([palette.light[key], palette.dark[key]]);
});

it.each(Object.keys(levels) as Level[])('los del nivel %s también', (level) => {
  const block = new RegExp(`\\[data-level='${level}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? '';
  for (const key of ['page', 'surface', 'soft', 'ink', 'muted', 'line'] as const) {
    const { light, dark } = levels[level];
    expect(block).toContain(`--color-${key}: light-dark(${light[key]}, ${dark[key]});`);
  }
});

it('y los de las portadas', () => {
  palette.worlds.forEach((color, i) =>
    expect(css).toContain(`--color-world-${String(i + 1)}: ${color};`),
  );
});

it('y los acentos', () => {
  for (const { fill, ink } of Object.values(accents))
    expect(css).toMatch(new RegExp(`--color-accent: ${fill};\\s+--color-on-accent: ${ink};`));
});

it('la etiqueta también', () => {
  expect(css).toContain(`--color-label: ${palette.label.background};`);
  expect(css).toContain(`--color-label-ink: ${palette.label.ink};`);
});

it('el color de NexoSkill es el que se calcula para cualquier institución', () => {
  for (const [name, value] of Object.entries(brandVariables(NEUTRAL)))
    expect(css).toContain(`${name}: ${value};`);
});
