import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { brandVariables } from './brand';
import { accents, NEUTRAL, palette } from './palette';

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
  'day-class': 'dayClass',
  'day-due': 'dayDue',
  'day-exam': 'dayExam',
  'day-pay': 'dayPay',
  'day-course': 'dayCourse',
  'day-event': 'dayEvent',
  pen: 'pen',
};

it.each(Object.entries(names))('--color-%s es el mismo que se comprueba', (css_name, key) => {
  const found = new RegExp(
    `--color-${css_name}: light-dark\\((#[0-9a-f]{6}), (#[0-9a-f]{6})\\)`,
  ).exec(css);
  expect(found?.slice(1)).toEqual([palette.light[key], palette.dark[key]]);
});

it('y los de las portadas', () => {
  palette.worlds.forEach((color, i) =>
    expect(css).toContain(`--color-world-${String(i + 1)}: ${color};`),
  );
});

it('y los de las opciones', () => {
  const { light, dark, ink } = palette.options;
  light.forEach((color, i) =>
    expect(css).toContain(`--color-opt-${String(i + 1)}: light-dark(${color}, ${dark[i] ?? ''});`),
  );
  expect(css).toContain(`--color-on-opt: light-dark(${ink.light}, ${ink.dark});`);
  expect(css).toContain(`--color-show: ${palette.show};`);
});

it('y los acentos', () => {
  const { base, ...own } = accents;
  expect(css).toMatch(
    new RegExp(`--color-accent: ${base.fill};\\s+--color-on-accent: ${base.ink};`),
  );
  for (const [level, { fill, ink }] of Object.entries(own)) {
    const block = new RegExp(`\\[data-level='${level}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? '';
    expect(block).toContain(`--color-accent: ${fill};`);
    expect(block).toContain(`--color-on-accent: ${ink};`);
  }
});

it('para adultos la letra pesa menos, y en los colegios como siempre', () => {
  for (const level of ['KINDER', 'PRIMARY', 'SCHOOL', 'HIGHER', 'ACADEMY', 'CENTER', 'COMPANY']) {
    const block = new RegExp(`\\[data-level='${level}'\\] \\{([^}]+)\\}`).exec(css)?.[1] ?? '';
    const young = ['KINDER', 'PRIMARY', 'SCHOOL'].includes(level);
    expect(block).toContain(`--font-weight-label: ${young ? '600' : '500'};`);
    expect(block).toContain(`--font-weight-semibold: ${young ? '600' : '500'};`);
    expect(block).toContain(`--font-weight-bold: ${young ? '700' : '600'};`);
  }
});

it('la etiqueta también', () => {
  expect(css).toContain(`--color-label: ${palette.label.background};`);
  expect(css).toContain(`--color-label-ink: ${palette.label.ink};`);
  expect(css).toContain(`--color-paper: ${palette.paper.background};`);
  expect(css).toContain(`--color-paper-ink: ${palette.paper.ink};`);
  expect(css).toContain(`--color-paper-soft: ${palette.paper.soft};`);
});

it('y los del espacio del niño', () => {
  for (const [name, color] of Object.entries(palette.kid))
    expect(css).toContain(`--color-kid-${name}: ${color};`);
});

it('y los del sitio de ventas', () => {
  for (const [name, color] of Object.entries(palette.site))
    expect(css).toContain(`--color-site-${name}: ${color};`);
});

it('el color de NexoSkill es el que se calcula para cualquier institución', () => {
  for (const [name, value] of Object.entries(brandVariables(NEUTRAL)))
    expect(css).toContain(`${name}: ${value};`);
});
