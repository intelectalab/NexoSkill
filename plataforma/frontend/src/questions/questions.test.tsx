import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, TemplateContext } from '../template';
import { ChildContext } from '../theme/child';
import { Activity } from './Activity';
import type { ActivityState, Board, Played, Prompt, Result } from './api';
import { BankView } from './BankView';
import { categoryPath } from './categories';
import type { Image } from './images';
import { groups, kinds } from './kinds';
import { Player } from './Player';
import { PlainContext } from './presentation';
import { type Picked, QuestionPicker } from './QuestionPicker';
import { SAMPLE_FILE } from './stage';
import { TypesPage } from './TypesPage';

/** Un micrófono que siempre oye lo mismo. */
class FakeRecorder {
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(readonly stream: unknown) {}
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['voz']) });
    this.onstop?.();
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body?: unknown) => Response>;
const calls: { key: string; url: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  Element.prototype.scrollIntoView = () => undefined;
  window.scrollTo = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  // Tampoco están en el navegador simulado de las pruebas
  document.elementFromPoint = () => null;
  URL.createObjectURL = () => 'blob:voz';
  URL.revokeObjectURL = () => undefined;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: () => undefined }] }),
    },
  });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ key, url, body });
    const route = routes[key];
    return route
      ? Promise.resolve(route(body))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('la página de tipos muestra los grupos en su orden, y ninguno vacío', () => {
  expect(groups.map((group) => group.name)).toEqual([
    'Para cualquier curso',
    'Lectura e idiomas',
    'Matemática',
    'Ingeniería',
    'Trabajo y procedimientos',
    'Salud y trabajo',
    'Juegos que enseñan',
    'Explorar y decidir',
  ]);
  expect(groups.every((group) => Object.keys(group.kinds).length > 0)).toBe(true);
});

const picture = (id: string): Image => ({
  id,
  ratio: 1.5,
  url: `/${id}.webp`,
  alt: `Imagen ${id}`,
  author: 'Rosa Quispe',
  license: 'CC_BY',
  source: 'https://ejemplo.test/foto',
});
const chip = (id: string) => ({ id, text: id.toUpperCase() });
const items = (id: string) => ({ ...chip(id), options: [chip(`${id}a`), chip(`${id}b`)] });
type User = ReturnType<typeof userEvent.setup>;
const slide = (name: RegExp, value: string) =>
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value } });
const press = (name: string | RegExp) => async (user: User) =>
  user.click(screen.getByRole('button', { name }));

/** Por tipo: qué recibe, cómo se responde solo con el teclado o tocando, y qué se envía. */
const cases: Record<
  string,
  { prompt: object; solution: unknown; act: (user: User) => unknown; sends: unknown }
> = {
  unit_calc: {
    prompt: {
      unit: 'write',
      units: [],
      table: {
        title: 'Factor de goteo',
        rows: [
          { text: 'Macrogoteo', value: '20' },
          { text: 'Microgoteo', value: '60' },
        ],
        mine: 'Microgoteo',
      },
    },
    solution: { text: '120 gotas/min' },
    act: async (user) => {
      expect(screen.getByRole('table', { name: 'Factor de goteo' })).toBeInTheDocument();
      expect(screen.getByText('Tu caso:')).toHaveTextContent('Tu caso: Microgoteo');
      await user.type(screen.getByLabelText('Tu respuesta'), '120');
      await user.type(screen.getByLabelText('Unidad'), 'gotas/min');
    },
    sends: { value: '120', unit: 'gotas/min' },
  },
  compare_docs: {
    prompt: {
      left: 'Factura',
      right: 'Guía',
      rows: [
        { ...chip('p'), left: '120 kg', right: '210 kg' },
        { ...chip('d'), left: 'Callao', right: 'Callao' },
      ],
    },
    solution: { fields: ['p'] },
    act: async (user) => {
      const all = screen.getByRole('checkbox', { name: /^Todo cuadra/ });
      await user.click(all);
      screen.getByRole('checkbox', { name: 'No cuadra: P' }).focus();
      await user.keyboard(' ');
      // Las dos cosas a la vez no pueden ser
      expect(all).not.toBeChecked();
    },
    sends: { matches: false, fields: ['p'] },
  },
  critical_order: {
    prompt: { items: [chip('b'), chip('x'), chip('a')], spare: true },
    solution: { sequence: ['a', 'b'], critical: ['b'] },
    act: async (user) => {
      await press('Sacar: X')(user);
      await press('Sacar: A')(user);
      await press('Devolver: A')(user);
      await press('Subir: A')(user);
    },
    sends: { sequence: ['a', 'b'] },
  },
  priority_order: {
    prompt: { items: [chip('b'), chip('a'), chip('c')] },
    solution: { sequence: ['a', 'b', 'c'] },
    act: async (user) => {
      screen.getByRole('button', { name: 'Subir: A' }).focus();
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('button', { name: /^Sacar/ })).toBeNull();
    },
    sends: { sequence: ['a', 'b', 'c'] },
  },
  range_check: {
    prompt: {
      rows: [
        { ...chip('k'), case: 'Adulto', value: 6.8, unit: 'mmol/L', low: 3.5, high: 5 },
        { ...chip('g'), case: '', value: 90, unit: '', low: null, high: 99 },
      ],
    },
    solution: {
      states: { k: 'critical', g: 'in' },
      limits: { k: { critical_low: 2.5, critical_high: 6.5 }, g: {} },
    },
    act: async (user) => {
      expect(screen.getByText(/Normal: de 3.5 a 5 mmol\/L/)).toBeInTheDocument();
      expect(screen.getByText(/Normal: hasta 99/)).toBeInTheDocument();
      const radio = (group: string, name: string) =>
        within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name });
      await user.click(radio('K · Adulto', 'Crítico'));
      await user.click(radio('G', 'Dentro'));
    },
    sends: { states: { k: 'critical', g: 'in' } },
  },
  label_image: {
    prompt: {
      image: picture('i'),
      points: [
        { id: 'p1', x: 20, y: 30 },
        { id: 'p2', x: 60, y: 70 },
      ],
      labels: [chip('m'), chip('f'), chip('z')],
    },
    solution: { labels: { p1: 'm', p2: 'f' } },
    act: async (user) => {
      await press('M')(user);
      await press('Punto 1: vacío')(user);
      screen.getByRole('button', { name: 'F' }).focus();
      await user.keyboard('{Enter}');
      screen.getByRole('button', { name: 'Punto 2: vacío' }).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('button', { name: 'Punto 2: F' })).toBeInTheDocument();
    },
    sends: { labels: { p1: 'm', p2: 'f' } },
  },
  board: {
    prompt: {
      background: 'meadow',
      image: null,
      many: false,
      items: ['m', 'p'],
      targets: ['c', 'n'],
      elements: [
        { id: 'c', type: 'drawing', drawing: 'basket', x: 50, y: 70, size: 30, turn: 0 },
        { id: 'n', type: 'drawing', drawing: 'nest', x: 80, y: 70, size: 30, turn: 0 },
        { id: 'm', type: 'drawing', drawing: 'apple', x: 20, y: 20, size: 16, turn: 0 },
        { id: 'p', type: 'text', text: 'Pan', x: 60, y: 20, size: 8, turn: 0 },
      ],
    },
    solution: { places: { m: 'c' } },
    act: async (user) => {
      await press('Manzana')(user);
      await press('Dejar en: Canasta')(user);
      expect(screen.getByRole('button', { name: 'Manzana, en Canasta' })).toBeVisible();
      await press('Pan')(user);
      await press('Dejar en: Canasta. Tiene: Manzana')(user);
      // Cambia de idea: la manzana vuelve y va al nido
      await press('Manzana, en Canasta')(user);
      await press('Manzana')(user);
      await press('Dejar en: Nido')(user);
    },
    sends: { places: { p: 'c', m: 'n' } },
  },
  symbolic: {
    prompt: { letters: ['x'], constant: false },
    solution: { formula: 'x^2 + 6*x' },
    act: async (user) => {
      await user.type(screen.getByRole('textbox', { name: 'Tu respuesta' }), 'x');
      await press('Al cuadrado')(user);
    },
    sends: { text: 'x^2' },
  },
  stepwise: {
    prompt: { equation: '3*x + 4 = 19', letter: 'x', min_lines: 2 },
    solution: { letter: 'x', solutions: ['5'] },
    act: (user) =>
      user.type(screen.getByRole('textbox', { name: 'Línea 1' }), '3x = 15{Enter}x = 5'),
    sends: { lines: ['3x = 15', 'x = 5'] },
  },
  balance: {
    prompt: { left: { boxes: 3, weights: 2 }, right: { boxes: 1, weights: 10 } },
    solution: { value: 4 },
    act: async (user) => {
      await press('Quitar una caja de cada lado')(user);
      expect(screen.getByText('2 cajas y 2 bolitas')).toBeVisible();
      expect(screen.getByText('10 bolitas')).toBeVisible();
      await press('Uno más')(user);
      await press('Uno más')(user);
    },
    sends: { value: 2 },
  },
  paint_parts: {
    prompt: { shape: 'circle', parts: 4 },
    solution: { needed: 3 },
    act: async (user) => {
      await user.click(screen.getByRole('checkbox', { name: 'Parte 1' }));
      await user.keyboard('{ArrowRight} {ArrowRight} ');
      await user.click(screen.getByRole('checkbox', { name: 'Parte 1' }));
    },
    sends: { painted: [1, 2] },
  },
  curve_drag: {
    prompt: { family: 'parabola', moves: ['h', 'v', 'c'] },
    solution: { h: 2, v: -1, c: 1 },
    act: () => {
      fireEvent.change(screen.getByRole('slider', { name: /A la derecha/ }), {
        target: { value: '2' },
      });
      fireEvent.change(screen.getByRole('slider', { name: /Abertura/ }), {
        target: { value: '0' },
      });
      return Promise.resolve();
    },
    sends: { h: 2, v: 0, c: -0.5 },
  },
  quantity: {
    prompt: { unit: 'write', units: [] },
    solution: { text: '72 km/h' },
    act: async (user) => {
      await user.type(screen.getByRole('textbox', { name: 'Tu respuesta' }), '20');
      await user.type(screen.getByRole('textbox', { name: 'Unidad' }), 'm/s');
    },
    sends: { value: '20', unit: 'm/s' },
  },
  multi_stage: {
    prompt: {
      stages: [
        { ...chip('a'), unit: 'choose', units: ['m', 'm^2'] },
        { ...chip('b'), unit: 'none', units: [] },
      ],
    },
    solution: { stages: ['12 m^2', '60'] },
    act: async (user) => {
      await user.type(screen.getByRole('textbox', { name: 'Resultado 1' }), '12');
      await user.selectOptions(screen.getByRole('combobox', { name: 'Unidad' }), 'm^2');
      await user.type(screen.getByRole('textbox', { name: 'Resultado 2' }), '60');
    },
    sends: { stages: { a: { value: '12', unit: 'm^2' }, b: { value: '60', unit: '' } } },
  },
  match_chart: {
    prompt: {
      type: 'bars',
      size: 5,
      left: [chip('l1'), chip('l2')],
      charts: [
        { id: 'c1', heights: [1, 2] },
        { id: 'c2', heights: [2, 1] },
      ],
    },
    solution: { pairs: { l1: 'c1', l2: 'c2' } },
    act: async (user) => {
      await press('Gráfico B')(user);
      await press(/^L1/)(user);
      await press('Gráfico A')(user);
      await press(/^L2/)(user);
    },
    sends: { pairs: { l1: 'c2', l2: 'c1' } },
  },
  worked_solution: {
    prompt: {
      min_lines: 2,
      final: true,
      letters: ['x'],
      criteria: [{ id: 'c', text: 'Plantea', points: 2 }],
    },
    solution: { text: 'Modelo', formula: 'x' },
    act: async (user) => {
      await user.type(screen.getByRole('textbox', { name: 'Línea 1' }), 'Integro{Enter}Listo');
      await user.type(screen.getByRole('textbox', { name: 'Resultado final' }), 'x^2/2');
    },
    sends: { lines: ['Integro', 'Listo'], final: 'x^2/2' },
  },
  multi_part: {
    prompt: {
      elements: [
        { type: 'V', name: 'V1', from: [0, 0], to: [0, 1], label: '12 V' },
        { type: 'R', name: 'R1', from: [0, 0], to: [0, 1], label: '4 kΩ' },
      ],
      terminals: null,
      parts: [
        { ...chip('p1'), points: 2, wave: false, unit: 'shown', units: ['V'] },
        { ...chip('p2'), points: 1, wave: true, unit: 'shown', units: ['A'] },
      ],
    },
    solution: { parts: [{ text: '8 V' }, { formula: 'i(t) = 5*exp(-t)', unit: 'A' }] },
    act: async (user) => {
      expect(screen.getByRole('img', { name: /Fuente de voltaje V1, 12 V/ })).toBeVisible();
      await user.type(screen.getByRole('textbox', { name: 'Respuesta a' }), '8');
      await user.type(screen.getByRole('textbox', { name: /^Respuesta b/ }), '5e^(-t)');
    },
    sends: { parts: { p1: { value: '8', unit: '' }, p2: { text: '5e^(-t)' } } },
  },
  single: {
    prompt: { options: [chip('a'), chip('b')] },
    solution: { selected: 'a' },
    act: (user) => user.click(screen.getByRole('radio', { name: /B$/ })),
    sends: { selected: 'b' },
  },
  multi: {
    prompt: { options: [chip('x'), chip('y'), chip('z')] },
    solution: { selected: ['x'] },
    act: async (user) => {
      await user.click(screen.getByRole('checkbox', { name: /X$/ }));
      await user.click(screen.getByRole('checkbox', { name: /Z$/ }));
    },
    sends: { selected: ['x', 'z'] },
  },
  tf: {
    prompt: { statements: [chip('a'), chip('b')] },
    solution: { values: { a: true, b: false } },
    act: async (user) => {
      const [first, second] = screen.getAllByRole('radiogroup');
      await user.click(within(first as HTMLElement).getByRole('radio', { name: 'Falso' }));
      await user.click(within(second as HTMLElement).getByRole('radio', { name: 'Verdadero' }));
    },
    sends: { values: { a: false, b: true } },
  },
  match: {
    prompt: { left: [chip('l1'), chip('l2')], right: [chip('r1'), chip('r2'), chip('r3')] },
    solution: { pairs: { l1: 'r1', l2: 'r2' } },
    act: async (user) => {
      await press('R3')(user);
      await press(/^L1/)(user);
      await press('R2')(user);
      await press(/^L2/)(user);
      // Cambia de idea: otra ficha en el mismo espacio
      await press('R1')(user);
      await press(/^L1/)(user);
    },
    sends: { pairs: { l1: 'r1', l2: 'r2' } },
  },
  order: {
    prompt: { items: [chip('a'), chip('b'), chip('c')] },
    solution: { sequence: ['b', 'a', 'c'] },
    act: async (user) => {
      await press('Subir: C')(user);
      await press('Bajar: A')(user);
    },
    sends: { sequence: ['c', 'a', 'b'] },
  },
  drag_words: {
    prompt: { segments: ['Tiene ', { slot: 's1' }, '.'], bank: [chip('w1'), chip('w2')] },
    solution: { slots: { s1: 'w1' } },
    act: async (user) => {
      await press('W2')(user);
      await press(/^Espacio 1/)(user);
    },
    sends: { slots: { s1: 'w2' } },
  },
  numeric: {
    prompt: {},
    solution: { value: '90' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), '3/4'),
    sends: { value: '3/4' },
  },
  short_text: {
    prompt: { max_length: 100 },
    solution: { texts: ['uno', 'dos'] },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), 'tres'),
    sends: { text: 'tres' },
  },
  essay: {
    prompt: { min_words: 2, max_words: null, criteria: [{ id: 'c', text: 'Claridad', points: 1 }] },
    solution: { text: 'Un modelo' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), 'Hola a todos'),
    sends: { text: 'Hola a todos' },
  },
  reading: {
    prompt: { passage: 'Un texto', questions: [items('q1'), items('q2')] },
    solution: { answers: { q1: 'q1a', q2: 'q2b' } },
    act: async (user) => {
      await user.click(screen.getByRole('radio', { name: /Q1B$/ }));
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      await user.click(screen.getByRole('radio', { name: /Q2A$/ }));
    },
    sends: { answers: { q1: 'q1b', q2: 'q2a' } },
  },
  audio_single: {
    prompt: { audio: '/a.mp3', options: [chip('a'), chip('b')] },
    solution: { selected: 'a', transcript: 'Voy por pan' },
    act: async (user) => {
      expect(screen.getByLabelText('Audio')).toHaveAttribute('src', '/a.mp3');
      await user.click(screen.getByRole('radio', { name: /B$/ }));
    },
    sends: { selected: 'b' },
  },
  audio_dialog: {
    prompt: { audio: '/a.mp3', questions: [items('q1')] },
    solution: { answers: { q1: 'q1a' }, transcript: '' },
    act: (user) => user.click(screen.getByRole('radio', { name: /Q1B$/ })),
    sends: { answers: { q1: 'q1b' } },
  },
  dictation: {
    prompt: { audio: '/a.mp3' },
    solution: { text: 'Mi mamá' },
    act: (user) => user.type(screen.getByLabelText('Escribe lo que oyes'), 'mi mama'),
    sends: { text: 'mi mama' },
  },
  speak: {
    prompt: {
      text: 'Lee esto',
      max_seconds: 60,
      criteria: [{ id: 'c', text: 'Claro', points: 1 }],
    },
    solution: [],
    act: async (user) => {
      await press('Grabar')(user);
      await press('Terminar grabación')(user);
      expect(await screen.findByLabelText('Tu grabación')).toBeInTheDocument();
      // La puede cambiar antes de enviarla
      await press('Grabar otra vez')(user);
      expect(screen.getByRole('button', { name: 'Enviar respuesta' })).toBeDisabled();
      await press('Terminar grabación')(user);
    },
    sends: { recording: SAMPLE_FILE },
  },
  drag_classify: {
    prompt: { groups: [chip('g1'), chip('g2')], items: [chip('a'), chip('b')] },
    solution: { groups: { a: 'g1', b: 'g2' } },
    act: async (user) => {
      await press('A')(user);
      await press('Poner aquí: G2')(user);
      await press('B')(user);
      await press('Poner aquí: G2')(user);
      // La devuelve y la cambia de grupo
      await press('A, G2')(user);
      await press('A')(user);
      await press('Poner aquí: G1')(user);
    },
    sends: { groups: { a: 'g1', b: 'g2' } },
  },
  mark_words: {
    prompt: { tokens: [chip('el'), ' ', chip('gato'), ' ', chip('duerme'), '.'], total: 1 },
    solution: { marked: ['gato'] },
    act: async (user) => {
      // Todas las palabras son una sola parada del tabulador
      await user.tab();
      await user.keyboard('{ArrowRight}{ArrowRight} {ArrowLeft} {ArrowLeft}{ArrowLeft}');
      expect(screen.getByText('Marcaste 2 de 1')).toBeInTheDocument();
      await press('DUERME')(user);
    },
    sends: { marked: ['gato'] },
  },
  crossword: {
    prompt: {
      rows: 3,
      cols: 3,
      entries: [
        { id: 'sol', number: 1, row: 0, col: 0, down: false, length: 3, text: 'Da luz' },
        { id: 'sal', number: 1, row: 0, col: 0, down: true, length: 3, text: 'Está en el mar' },
      ],
    },
    solution: { answers: { sol: 'SOL', sal: 'SAL' } },
    act: async (user) => {
      await press(/Da luz/)(user);
      // Escribe seguido, se equivoca y corrige
      await user.keyboard('sox{Backspace}ñ1');
      await press(/Está en el mar/)(user);
      await user.keyboard('sal');
      // Un teclado que escribe la palabra de una vez también sirve
      await press(/Da luz/)(user);
      await user.paste('soñ');
    },
    sends: { cells: { '0,0': 'S', '0,1': 'O', '0,2': 'Ñ', '1,0': 'A', '2,0': 'L' } },
  },
  wordsearch: {
    prompt: {
      grid: ['SOL', 'XAX', 'MAR'],
      clues: [{ id: 'w', text: 'Da luz', length: 3, shown: false }],
    },
    solution: { words: { w: { word: 'sol', line: [0, 0, 0, 2] } } },
    act: async (user) => {
      await press(/^S, fila 1/)(user);
      await press(/^R, fila 3/)(user);
      await press('Quitar SAR')(user);
      // Con el teclado: Enter en la primera letra, flechas y Enter en la última
      screen.getByRole('button', { name: /^S, fila 1/ }).focus();
      await user.keyboard('{Enter}{ArrowRight}{ArrowRight}{Enter}');
      expect(screen.getByText('Marcaste 1 de 1')).toBeInTheDocument();
    },
    sends: { found: [[0, 0, 0, 2]] },
  },
  hotspot: {
    prompt: { image: picture('i'), parts: [chip('sol'), chip('mar')] },
    solution: { zones: { sol: { x: 80, y: 10, r: 5 }, mar: { x: 50, y: 90, r: 9 } } },
    act: async (user) => {
      // Sin atajos: se ve de quién es la imagen
      expect(screen.getByText(/Imagen: Rosa Quispe · CC BY/)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'fuente' })).toHaveAttribute(
        'href',
        'https://ejemplo.test/foto',
      );
      screen.getByRole('button', { name: /Toca dónde está: SOL/ }).focus();
      await user.keyboard('{ArrowRight}{ArrowUp}{ArrowUp}{Enter}');
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      // Pasa sola a la que falta, y la cruz se queda donde estaba
      screen.getByRole('button', { name: /Toca dónde está: MAR/ }).focus();
      await user.keyboard('{Shift>}{ArrowDown}{/Shift}{ArrowLeft}{Enter}');
    },
    sends: { points: { sol: [54, 42], mar: [50, 42.5] } },
  },
  find_image: {
    prompt: { image: picture('i'), total: 2 },
    solution: { zones: { a: { x: 80, y: 10, r: 5 } }, names: [chip('a')] },
    act: async (user) => {
      screen.getByRole('button', { name: /^Imagen\. Con el teclado/ }).focus();
      await user.keyboard('{Enter}{ArrowRight}{Enter}{ArrowRight}{Enter}');
      expect(screen.getByText('Marcaste 2 de 2')).toBeInTheDocument();
      await press('Quitar marca 1')(user);
    },
    sends: { points: [[54, 50]] },
  },
  compare_slider: {
    prompt: {
      before: { image: picture('i'), label: '1990' },
      after: { image: picture('j'), label: '2020' },
      options: [chip('a'), chip('b')],
    },
    solution: { selected: 'a' },
    act: async (user) => {
      const slider = screen.getByLabelText('Comparar 1990 y 2020');
      fireEvent.change(slider, { target: { value: '20' } });
      expect(screen.getByAltText('Imagen j')).toHaveStyle({ clipPath: 'inset(0 0 0 20%)' });
      await user.click(screen.getByRole('radio', { name: /B$/ }));
    },
    sends: { selected: 'b' },
  },
  timeline: {
    prompt: { events: [chip('a'), chip('b')], from: 1800, to: 1850, margin: 1 },
    solution: { years: { a: 1821, b: 1824 } },
    act: async (user) => {
      await user.type(screen.getByLabelText('Escribe el año: A'), '182');
      expect(screen.getByText('Escribe un año entre 1800 y 1850.')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Mueve hasta el año: B'), {
        target: { value: '1830' },
      });
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      await user.type(screen.getByLabelText('Escribe el año: A'), '1');
    },
    sends: { years: { a: 1821, b: 1830 } },
  },
  build_chart: {
    prompt: { bars: [chip('a'), chip('b')], max: 1, step: 0.1, unit: 'kg' },
    solution: { values: { a: 0.3, b: 0.6 } },
    act: (user) => {
      fireEvent.change(screen.getByRole('slider', { name: /^A/ }), { target: { value: '0.3' } });
      return user.tab();
    },
    sends: { values: { a: 0.3, b: 0 } },
  },
  slider_lab: {
    prompt: { height: 4, max: 3 },
    solution: { distance: 1 },
    act: (user) => {
      fireEvent.change(screen.getByLabelText(/Separación de la pared/), {
        target: { value: '0.9' },
      });
      return user.tab();
    },
    sends: { distance: 0.9 },
  },
  trace_mark: {
    prompt: { ask: 'all', seconds: 2, spots: [0.3, 0.6, 1.3], trace: [0, 1, 0, 0.3, 0] },
    solution: { marks: [0, 2] },
    act: async (user) => {
      await press(/^Subida 1/)(user);
      await press(/^Subida 2/)(user);
      await press(/^Subida 2/)(user);
      await press(/^Subida 3/)(user);
      expect(screen.getByText('2 marcados')).toBeInTheDocument();
    },
    sends: { marks: [0, 2] },
  },
  heart_sound: {
    prompt: { gaps: [1, 1], options: [chip('a'), chip('b')] },
    solution: { selected: 'a' },
    act: (user) => user.click(screen.getByRole('radio', { name: /B$/ })),
    sends: { selected: 'b' },
  },
  trace_measure: {
    prompt: { seconds: 3, trace: [0, 1, 0, 1, 0] },
    solution: { from: 0.5, to: 1.5 },
    act: () => {
      slide(/Punta derecha/, '1.4');
      slide(/Punta izquierda/, '0.4');
    },
    sends: { from: 0.4, to: 1.4 },
  },
  fold_box: {
    prompt: { side: 24, show_volume: true },
    solution: { cut: 4 },
    act: () => {
      slide(/Tamaño del corte/, '5');
      expect(screen.getByText(/980 cm³/)).toBeInTheDocument();
    },
    sends: { cut: 5 },
  },
  tangent: {
    prompt: {
      size: 5,
      show_slope: true,
      heights: Array.from({ length: 401 }, (_, i) => ((i - 200) / 40) ** 2),
    },
    solution: { x: [0] },
    act: () => {
      slide(/Punto x/, '1');
      expect(screen.getByText('x = 1.00 · pendiente 2.00')).toBeInTheDocument();
    },
    sends: { x: 1 },
  },
  integral: {
    prompt: { integrand: '9x^2', letter: 'x', letters: ['x'] },
    solution: { formula: '3x^3 + C' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), '3x^3'),
    sends: { text: '3x^3' },
  },
  letter_formula: {
    prompt: { letters: ['L', 'P'] },
    solution: { formula: 'P*L/4' },
    act: (user) => user.type(screen.getByLabelText('Tu respuesta'), 'P*L/2'),
    sends: { text: 'P*L/2' },
  },
  split_quantity: {
    prompt: { unit: 'choose', units: ['kN', 'MPa'], decimals: 1 },
    solution: { text: '33.3 MPa' },
    act: async (user) => {
      await user.type(screen.getByLabelText('Tu respuesta'), '33.3');
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      await user.selectOptions(screen.getByRole('combobox'), 'MPa');
    },
    sends: { value: '33.3', unit: 'MPa' },
  },
  param_single: {
    prompt: { options: [chip('a'), chip('b')] },
    solution: { selected: 'a' },
    act: (user) => user.click(screen.getByRole('radio', { name: /B$/ })),
    sends: { selected: 'b' },
  },
  param_tf: {
    prompt: { statement: 'A soporta más.' },
    solution: { value: true },
    act: (user) => user.click(screen.getByRole('radio', { name: 'Falso' })),
    sends: { value: false },
  },
  matrix: {
    prompt: { rows: 1, columns: 2, given: [[['1', '2']]], operation: 'own' },
    solution: { cells: [['3', '1/2']] },
    act: async (user) => {
      await user.type(screen.getByLabelText('Fila 1, columna 1'), '3');
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      await user.type(screen.getByLabelText('Fila 1, columna 2'), '1/2');
    },
    sends: { cells: [['3', '1/2']] },
  },
  value_set: {
    prompt: {},
    solution: { text: '-1 + 3i ; -1 - 3i' },
    act: (user) => user.type(screen.getByLabelText('Tus valores'), '-1 + 3i'),
    sends: { text: '-1 + 3i' },
  },
  interval: {
    prompt: {},
    solution: { text: '[2, 4)' },
    act: (user) => user.type(screen.getByLabelText('Tu intervalo'), '(2, 4)'),
    sends: { text: '(2, 4)' },
  },
  diagram_draw: {
    prompt: { diagram: 'shear', length: 6, loads: [{ at: 2, force: 30 }], step: 2.5, max: 40 },
    solution: { levels: [20, -10] },
    act: () => {
      slide(/De 0 a 2 m/, '20');
      slide(/De 2 a 6 m/, '-10');
    },
    sends: { levels: [20, -10] },
  },
  surface_3d: {
    prompt: {
      heights: [
        [0, 1, 2],
        [1, 2, 3],
        [2, 3, null],
      ],
      options: [chip('a'), chip('b')],
    },
    solution: { selected: 'a' },
    act: (user) => {
      slide(/Girar/, '90');
      return user.click(screen.getByRole('radio', { name: /B$/ }));
    },
    sends: { selected: 'b' },
  },
  time_function: {
    prompt: { ask: 'both', name: 'v', unit: 'V', axis: { low: 0, high: 15, step: 0.5, time: 10 } },
    solution: { formula: '12 - 12e^(-t/2)', start: 0, end: 12, tau: 2 },
    act: async (user) => {
      await user.type(screen.getByLabelText('v(t)'), '12 - 12e^(-t/2)');
      expect(screen.getByRole('button', { name: 'Comprobar' })).toBeDisabled();
      slide(/Final/, '12');
      slide(/Constante de tiempo/, '2');
    },
    sends: { text: '12 - 12e^(-t/2)', start: 0, end: 12, tau: 2 },
  },
  satisfies: {
    prompt: {
      function: 'y',
      letters: ['x'],
      equation: "y' - 3*y = 0",
      conditions: ['y(0) = 2'],
      constants: [],
    },
    solution: { formula: '2e^(3x)' },
    act: (user) => user.type(screen.getByLabelText('y(x)'), 'e^(3x)'),
    sends: { text: 'e^(3x)' },
  },
};
const byTeacher = ['essay', 'speak', 'worked_solution'];

/** Los juegos: su tablero, y las jugadas que salen al usarlo. */
const games: Record<
  string,
  { prompt: object; board: object; act: (user: User) => Promise<void>; moves: object[] }
> = {
  memory_pairs: {
    prompt: { total: 2 },
    board: {
      tries: 1,
      found: 1,
      cards: [
        { found: true, text: 'Vaca' },
        { found: false, text: null },
        { found: true, text: 'Ternero' },
        { found: false, text: null },
      ],
    },
    act: async (user) => {
      await press('Carta 1: Vaca, encontrada')(user);
      await press('Carta 2: tapada')(user);
      screen.getByRole('button', { name: 'Carta 4: tapada' }).focus();
      await user.keyboard('{Enter}');
      expect(screen.getByRole('button', { name: 'Carta 4: tapada' })).toHaveFocus();
      await press('Rendirme')(user);
    },
    moves: [{ card: 1 }, { card: 3 }, { stop: true }],
  },
  recall_cards: {
    prompt: { total: 3 },
    board: { known: 1, front: 'Na', back: 'Sodio' },
    act: async (user) => {
      await press('Todavía no')(user);
      await press('La sabía')(user);
    },
    moves: [{ known: false }, { known: true }],
  },
  time_attack: {
    prompt: { seconds: 60, goal: 5 },
    board: { hits: 0, misses: 0, operation: '3 + 4', left: 30000, last: null },
    act: async (user) => {
      const answer = screen.getByLabelText('¿Cuánto es 3 + 4?');
      expect(answer).toHaveFocus();
      await user.type(answer, 'x{Enter}');
      await user.clear(answer);
      await user.type(answer, '7{Enter}');
      expect(answer).toHaveValue('');
      await press('Terminar')(user);
    },
    moves: [{ value: 7 }, { stop: true }],
  },
  word_wheel: {
    prompt: { total: 3, seconds: null },
    board: {
      letters: ['A', 'B', 'Ñ'].map((letter) => ({
        letter,
        state: letter === 'A' ? 'now' : 'left',
      })),
      ...{ waits: false, hits: 0, misses: 0, pending: 3, last: null, left: null },
      clue: { letter: 'A', has: false, text: 'Se bebe' },
    },
    act: async (user) => {
      await user.type(screen.getByLabelText('Tu respuesta'), 'agua{Enter}');
      await press('Pasapalabra')(user);
      await press('Terminar')(user);
    },
    moves: [{ say: 'agua' }, { pass: true }, { stop: true }],
  },
  puzzle: {
    prompt: { image: picture('i'), size: 3, show: true, seconds: null },
    board: {
      ...{ waits: false, placed: 0, misses: 0, last: null, left: null },
      pieces: Array.from({ length: 9 }, (_, i) => ({
        ...{ row: Math.floor(i / 3), col: i % 3, placed: false },
      })),
    },
    act: async (user) => {
      await press('Pieza 2')(user);
      await press('Fila 1, columna 2: vacía')(user);
      await press('Rendirme')(user);
    },
    moves: [{ piece: 1, slot: 1 }, { stop: true }],
  },
  branched_story: {
    prompt: {},
    board: {
      image: picture('i'),
      text: 'Ves humo.',
      ending: '',
      options: [chip('a'), chip('b')],
      path: [{ text: 'Entrar', result: 'Se cierra la puerta.' }],
    },
    act: async (user) => {
      expect(screen.getByText('Se cierra la puerta.')).toBeInTheDocument();
      expect(screen.getByAltText('Imagen i')).toBeInTheDocument();
      await press('B')(user);
    },
    moves: [{ option: 'b' }],
  },
  paused_scene: {
    prompt: { total: 1, length: 2 },
    board: {
      number: 1,
      image: null,
      text: 'El agua hierve.',
      hits: 0,
      pause: {
        text: '¿Qué sale?',
        options: [chip('a'), chip('b')],
        picked: null,
        right: null,
        note: '',
      },
    },
    act: async (user) => {
      // No deja seguir sin responder
      expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Responder' })).toBeDisabled();
      await user.click(screen.getByRole('radio', { name: /B$/ }));
      await press('Responder')(user);
    },
    moves: [{ pick: 'b' }],
  },
  branched_clinical: {
    prompt: { image: null, text: 'Rosa está cansada.', options: [chip('a'), chip('b')] },
    board: {
      decided: null,
      exams: [
        { id: 'e1', name: 'Hemograma', result: 'Bajo' },
        { id: 'e2', name: 'Radiografía', result: null },
      ],
    },
    act: async (user) => {
      expect(screen.getByText('Bajo', { exact: false })).toBeInTheDocument();
      await press(/^Radiografía/)(user);
      await user.click(screen.getByRole('radio', { name: /A$/ }));
      await press('Decidir')(user);
    },
    moves: [{ exam: 'e2' }, { decide: 'a' }],
  },
};

const wrong = (solution: unknown): Result => ({
  state: 'WRONG',
  fraction: 0,
  feedback: [],
  solution,
  explanation: 'Porque sí.',
});

it.each(Object.entries(games))(
  '%s: se juega con el teclado, y cada jugada lleva su turno',
  async (kind, { prompt, board, act, moves }) => {
    const user = userEvent.setup();
    const sent: { turn: number; move: object }[] = [];
    const onMove = (turn: number, move: object): Promise<Played> => {
      sent.push({ turn, move });
      return Promise.resolve({ board: { turn: turn + 1, ...board }, result: null });
    };
    render(
      <Player
        kind={kind}
        prompt={{ stem: 'Juego', ...prompt } as Prompt}
        board={{ turn: 0, ...board } as Board}
        response={null}
        result={null}
        onCheck={() => Promise.reject(new Error('No se envía'))}
        onMove={onMove}
      />,
    );
    expect(screen.queryByRole('button', { name: /^(Comprobar|Enviar)/ })).toBeNull();
    await act(user);
    expect(sent).toEqual(moves.map((move, turn) => ({ turn, move })));
  },
);

it('al responder una pausa dice cuál era, y recién entonces deja continuar', async () => {
  const user = userEvent.setup();
  const pause = {
    text: '¿Qué sale?',
    options: [chip('a'), chip('b')],
    picked: null as string | null,
    right: null as string | null,
    note: '',
  };
  const scene = { number: 1, image: null, text: 'Hierve.', hits: 0 };
  const onMove = vi
    .fn<(turn: number, move: object) => Promise<Played>>()
    .mockResolvedValueOnce({
      board: { turn: 1, ...scene, pause: { ...pause, picked: 'b', right: 'a', note: 'Es vapor.' } },
      result: null,
    })
    .mockResolvedValueOnce({
      board: { turn: 2, ...scene, number: 2, text: 'Sube.', pause: null },
      result: null,
    });
  render(
    <Player
      kind="paused_scene"
      prompt={{ stem: 'Mira', total: 1, length: 3 }}
      board={{ turn: 0, ...scene, pause }}
      response={null}
      result={null}
      onCheck={() => Promise.reject(new Error('No se envía'))}
      onMove={onMove}
    />,
  );
  await user.click(screen.getByRole('radio', { name: /B$/ }));
  await press('Responder')(user);
  expect(await screen.findByText('No era esa. La correcta: A')).toBeInTheDocument();
  expect(screen.getByText('Es vapor.')).toBeInTheDocument();
  await press('Continuar')(user);
  expect(await screen.findByText('Sube.')).toBeInTheDocument();
  // Quien usa lector de pantalla empieza por la escena nueva
  expect(document.activeElement).toHaveTextContent('Sube.');
});

it('al quitar una escena, las decisiones siguen apuntando a las mismas', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const story = kinds.branched_story;
  if (story) render(<story.Form value={story.sample.content} onChange={onChange} errors={{}} />);
  // Los botones de una lista de adentro se llaman igual: el de la escena 3 es el único «Quitar 3»
  await press('Quitar 3')(user);
  const { scenes } = onChange.mock.calls[0]?.[0] as {
    scenes: { options: { to: number | null }[] }[];
  };
  expect(scenes).toHaveLength(4);
  expect(scenes.map((s) => s.options.map((o) => o.to))).toEqual([[1, null], [2, 3], [], []]);
});

const inLibrary = { ...picture('i'), can_change: true };
const libraryPage = (...data: unknown[]) =>
  json({ data, meta: { total: data.length, page: 1, pages: 1 } });

it('el docente elige una imagen de la biblioteca, marca puntos y les pone nombre', async () => {
  const user = userEvent.setup();
  routes = { 'GET /images': () => libraryPage(inLibrary) };
  const touch = kinds.hotspot;
  const onChange = vi.fn();
  const view = render(<div />);
  const show = (value: unknown) =>
    touch && view.rerender(<touch.Form value={value} onChange={onChange} errors={{}} />);
  show(touch?.empty);
  await press('Elegir imagen')(user);
  await user.click(screen.getByRole('tab', { name: 'Mis imágenes' }));
  await user.click(await screen.findByRole('button', { name: 'Usar: Imagen i' }));
  expect(onChange).toHaveBeenLastCalledWith({ image: inLibrary, spots: [] });
  expect(screen.queryByRole('dialog')).toBeNull();

  show({ image: inLibrary, spots: [] });
  screen.getByRole('button', { name: /marcar un punto/ }).focus();
  await user.keyboard('{ArrowRight}{Enter}');
  const spots = [{ name: '', x: 54, y: 50, r: 7 }];
  expect(onChange).toHaveBeenLastCalledWith({ image: inLibrary, spots });

  show({ image: inLibrary, spots });
  await user.type(screen.getByLabelText('Nombre del punto 1'), 'A');
  expect(onChange).toHaveBeenLastCalledWith({
    image: inLibrary,
    spots: [{ ...spots[0], name: 'A' }],
  });
  await press('Mover el punto 1')(user);
  screen.getByRole('button', { name: /marcar un punto/ }).focus();
  await user.keyboard('{ArrowUp}{Enter}');
  expect(onChange).toHaveBeenLastCalledWith({ image: inLibrary, spots: [{ ...spots[0], y: 46 }] });
});

it('subir una imagen pide su licencia y su fuente, y muestra lo que falta', async () => {
  const user = userEvent.setup();
  let sent: FormData | null = null;
  routes = {
    'GET /images': () => libraryPage(),
    'POST /images': () => json({ errors: { source: ['Escribe de dónde salió.'] } }, 422),
  };
  const plain = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (init.body instanceof FormData) sent = init.body;
    return plain(url, init);
  });
  const touch = kinds.hotspot;
  const onChange = vi.fn();
  if (touch) render(<touch.Form value={touch.empty} onChange={onChange} errors={{}} />);
  await press('Elegir imagen')(user);
  await user.click(screen.getByRole('tab', { name: 'Mis imágenes' }));
  expect(await screen.findByText(/Todavía no hay imágenes/)).toBeInTheDocument();
  await user.click(screen.getByRole('tab', { name: 'Subir' }));
  expect(screen.getByRole('button', { name: 'Guardar y usar' })).toBeDisabled();
  await user.upload(
    screen.getByLabelText('Elegir imagen', { selector: 'input' }),
    new File(['x'], 'a.png', { type: 'image/png' }),
  );
  await user.click(screen.getByLabelText('Qué se ve'));
  await user.tab();
  expect(screen.getByText('Escribe qué se ve en la imagen.')).toBeInTheDocument();
  await user.type(screen.getByLabelText('Qué se ve'), 'Un corazón');
  expect(screen.queryByText('Escribe qué se ve en la imagen.')).toBeNull();
  await user.type(screen.getByLabelText('Autor'), 'Rosa');
  await user.selectOptions(screen.getByLabelText('Licencia'), 'CC_BY');
  await press('Guardar y usar')(user);
  expect(await screen.findByText('Escribe de dónde salió.')).toBeInTheDocument();
  expect(Object.fromEntries((sent as unknown as FormData).entries())).toMatchObject({
    alt: 'Un corazón',
    author: 'Rosa',
    license: 'CC_BY',
    source: '',
  });
  expect(onChange).not.toHaveBeenCalled();

  // Lo que hizo uno mismo no lleva fuente
  await user.selectOptions(screen.getByLabelText('Licencia'), 'OWN');
  expect(screen.queryByLabelText('Fuente')).toBeNull();
  routes['POST /images'] = () => json({ data: inLibrary }, 201);
  await press('Guardar y usar')(user);
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith({ image: inLibrary, spots: [] }));
});

it('del banco libre: busca cuando se lo piden, y la copia con lo que se ve en ella', async () => {
  const user = userEvent.setup();
  const volcano = {
    key: 'k1',
    url: '/api/v1/images/free/k1',
    title: 'Misti',
    author: 'Ana Ruiz',
    license: 'CC_BY_SA',
    license_url: 'https://creativecommons.org/licenses/by-sa/4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Misti.jpg',
    ratio: 1.5,
  };
  const asked: string[] = [];
  const taken: unknown[] = [];
  routes = {
    'GET /images': () => libraryPage(),
    'GET /images/free/open': () => json({ data: { open: true } }),
    'GET /images/free': () => {
      asked.push('sí');
      return json({ data: [volcano], meta: { page: 1, more: false } });
    },
    'POST /images/free/k1': (body) => {
      taken.push(body);
      return json({ data: { ...inLibrary, free: true } }, 201);
    },
  };
  const touch = kinds.hotspot;
  const onChange = vi.fn();
  if (touch) render(<touch.Form value={touch.empty} onChange={onChange} errors={{}} />);
  await press('Elegir imagen')(user);
  await user.click(await screen.findByRole('tab', { name: 'Banco libre' }));
  await user.type(screen.getByLabelText('¿Qué buscas?'), 'volcán');
  expect(asked).toEqual([]);
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('button', { name: 'Elegir: Misti' }));
  expect(screen.getByRole('link', { name: 'CC BY-SA' })).toHaveAttribute(
    'href',
    volcano.license_url,
  );
  // Sin decir qué se ve, no entra
  expect(screen.getByRole('button', { name: 'Usar esta imagen' })).toBeDisabled();
  await user.type(screen.getByLabelText('Qué se ve'), 'Un volcán nevado');
  await press('Usar esta imagen')(user);
  await vi.waitFor(() => expect(onChange).toHaveBeenCalled());
  expect(taken).toEqual([{ alt: 'Un volcán nevado' }]);
});

it('la administración retira una imagen por un reclamo; a quién se debe no se cambia', async () => {
  const user = userEvent.setup();
  const withdrawn = vi.fn();
  routes = {
    'GET /images': () =>
      libraryPage({ ...inLibrary, license: 'CC_BY', free: true, can_withdraw: true }),
    'POST /images/i/withdrawal': () => {
      withdrawn();
      return new Response(null, { status: 204 });
    },
  };
  const touch = kinds.hotspot;
  if (touch) render(<touch.Form value={touch.empty} onChange={vi.fn()} errors={{}} />);
  await press('Elegir imagen')(user);
  await user.click(screen.getByRole('tab', { name: 'Mis imágenes' }));
  await user.click(await screen.findByRole('button', { name: /^Cambiar los datos de/ }));
  expect(screen.getByLabelText('Qué se ve')).toBeInTheDocument();
  expect(screen.queryByLabelText('Autor')).toBeNull();
  await press('Volver a la biblioteca')(user);
  await user.click(await screen.findByRole('button', { name: /^Retirar por un reclamo/ }));
  await press('Sí, retirarla')(user);
  await vi.waitFor(() => expect(withdrawn).toHaveBeenCalledOnce());
});

it('una imagen en uso no se borra, y dice por qué', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /images': () =>
      libraryPage(inLibrary, { ...inLibrary, id: 'j', alt: 'Ajena', can_change: false }),
    'DELETE /images/i': () =>
      json({ errors: { image: ['Esta imagen ya está en una pregunta.'] } }, 422),
  };
  const touch = kinds.hotspot;
  if (touch) render(<touch.Form value={touch.empty} onChange={vi.fn()} errors={{}} />);
  await press('Elegir imagen')(user);
  await user.click(screen.getByRole('tab', { name: 'Mis imágenes' }));
  await user.click(await screen.findByRole('button', { name: 'Borrar: Imagen i' }));
  expect(screen.queryByRole('button', { name: 'Borrar: Ajena' })).toBeNull();
  await press('Sí, borrar')(user);
  expect(await screen.findByText('Esta imagen ya está en una pregunta.')).toBeInTheDocument();
});

it('si la imagen no carga, se lee qué mostraba', async () => {
  const { prompt = {} } = cases.find_image ?? {};
  render(
    <Player
      kind="find_image"
      prompt={{ stem: 'Busca', ...prompt } as Prompt}
      response={null}
      result={null}
      onCheck={() => Promise.reject(new Error('No se envía'))}
    />,
  );
  fireEvent.error(screen.getByAltText('Imagen i'));
  expect(await screen.findByText(/Imagen i\. No se pudo abrir/)).toBeInTheDocument();
});

it('al acabarse el tiempo, el contrarreloj termina solo', async () => {
  const board: Board = { turn: 4, hits: 2, misses: 0, operation: '1 + 1', left: 0, last: null };
  const onMove = vi.fn(() =>
    Promise.resolve({
      board: { ...board, turn: 5, operation: null, left: null },
      result: wrong([]),
    }),
  );
  render(
    <Player
      kind="time_attack"
      prompt={{ stem: 'Juego', seconds: 60, goal: 5 }}
      board={board}
      response={null}
      result={null}
      onCheck={() => Promise.reject(new Error('No se envía'))}
      onMove={onMove}
    >
      <p>Sigue</p>
    </Player>,
  );
  expect(await screen.findByText('Porque sí.')).toBeInTheDocument();
  expect(onMove).toHaveBeenCalledExactlyOnceWith(4, { stop: true });
  expect(screen.getByText('2 de 5 aciertos')).toBeInTheDocument();
  expect(screen.queryByText('Respuesta correcta')).toBeNull();
  expect(screen.getByText('Sigue')).toBeInTheDocument();
});

it('en la sopa de letras se marca una palabra arrastrando', () => {
  const onChange = vi.fn();
  const Answer = kinds.wordsearch?.Answer;
  const prompt = { stem: 'Busca', ...cases.wordsearch?.prompt } as Prompt;
  if (Answer)
    render(
      <Answer prompt={prompt} value={null} onChange={onChange} disabled={false} discarded={[]} />,
    );
  const first = screen.getByRole('button', { name: /^S, fila 1/ });
  const drag = (to: RegExp) => {
    document.elementFromPoint = () => screen.getByRole('button', { name: to });
    fireEvent.pointerDown(first, { button: 0 });
    fireEvent.pointerUp(window);
    fireEvent.click(first);
  };
  drag(/^X, fila 2, columna 3/);
  expect(onChange).not.toHaveBeenCalled();
  drag(/^L, fila 1/);
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ found: [[0, 0, 0, 2]] });
});

it('la grabación se sube una sola vez, aunque el envío falle', async () => {
  const user = userEvent.setup();
  const path = '/learn/courses/c/items/i/questions/q1';
  let sent = 0;
  routes = {
    [`POST ${path}/recording`]: () => json({ data: { id: 'f1' } }, 201),
    'GET /files/f1': () => json({ data: { status: 'CLEAN' } }),
    [`POST ${path}`]: () => {
      if (sent++ === 0) throw new Error('Sin red');
      const result = { state: 'SENT', fraction: null, feedback: [], solution: [], explanation: '' };
      return json({ data: { result, finished: true, percent: null } });
    },
  };
  const question = {
    id: 'q1',
    kind: 'speak',
    prompt: { stem: 'Habla', text: '', max_seconds: 60, criteria: [] },
    response: null,
    result: null,
  };
  render(<Activity courseId="c" itemId="i" initial={activity([question])} />);
  await press('Grabar')(user);
  await press('Terminar grabación')(user);
  await press('Enviar respuesta')(user);
  await screen.findByRole('alert');
  await press('Enviar respuesta')(user);
  expect(await screen.findByText('Respuesta enviada')).toBeInTheDocument();
  expect(calls.filter((c) => c.key.endsWith('/recording'))).toHaveLength(1);
  const bodies = calls.filter((c) => c.key === `POST ${path}`).map((c) => c.body);
  expect(bodies[0]).toMatchObject({ response: { recording: 'f1' } });
  expect(bodies[1]).toEqual(bodies[0]);
});

it('sin permiso para el micrófono, lo dice', async () => {
  const user = userEvent.setup();
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => Promise.reject(new Error('NotAllowedError')) },
  });
  const Form = kinds.dictation?.Form;
  if (Form) render(<Form value={kinds.dictation?.empty} onChange={vi.fn()} errors={{}} />);
  await press('Grabar')(user);
  expect(await screen.findByRole('alert')).toHaveTextContent('Dale permiso');
});

it('el docente sube el audio de la pregunta y espera al antivirus', async () => {
  const user = userEvent.setup();
  routes = {
    'POST /files': () => json({ data: { id: 'f1', name: 'dialogo.mp3', status: 'PENDING' } }, 201),
    'GET /files/f1': () => json({ data: { status: 'CLEAN' } }),
  };
  const onChange = vi.fn();
  const Form = kinds.dictation?.Form;
  if (Form) render(<Form value={kinds.dictation?.empty} onChange={onChange} errors={{}} />);
  await user.upload(
    screen.getByLabelText('Subir un audio'),
    new File(['x'], 'dialogo.mp3', { type: 'audio/mpeg' }),
  );
  await vi.waitFor(() =>
    expect(onChange).toHaveBeenCalledWith({ audio: { id: 'f1', name: 'dialogo.mp3' }, text: '' }),
  );
});

it('un juego se prueba en la vista previa enviando todas las jugadas', async () => {
  const user = userEvent.setup();
  let turn = 0;
  routes = {
    'POST /questions/preview': () =>
      json({
        data: {
          kind: 'recall_cards',
          prompt: { stem: 'Repasa', total: 4 },
          board: { turn: turn++, known: 0, front: 'Na', back: turn > 1 ? 'Sodio' : null },
          result: null,
        },
      }),
  };
  render(<TypesPage />);
  await press('Probar: Tarjetas')(user);
  await user.click(await screen.findByRole('button', { name: 'Ver respuesta' }));
  await user.click(await screen.findByRole('button', { name: 'La sabía' }));
  const tried = () => calls.filter((c) => c.key === 'POST /questions/preview');
  await vi.waitFor(() => expect(tried()).toHaveLength(3));
  expect(tried()[0]?.body).not.toHaveProperty('moves');
  expect(tried()[2]?.body).toMatchObject({
    kind: 'recall_cards',
    moves: [{ move: { flip: true } }, { move: { known: true } }],
  });
});

it('cada tipo disponible tiene su caso aquí', () => {
  expect([...Object.keys(cases), ...Object.keys(games)].sort()).toEqual(Object.keys(kinds).sort());
});

it.each(Object.entries(cases))(
  '%s: se responde sin arrastrar y muestra la solución al cerrar',
  async (kind, { prompt, solution, act, sends }) => {
    const user = userEvent.setup();
    const result = {
      state: byTeacher.includes(kind) ? 'SENT' : 'WRONG',
      fraction: 0,
      feedback: [],
      solution,
      explanation: 'Porque sí.',
    } as Result;
    const onCheck = vi.fn(() => Promise.resolve(result));
    render(
      <Player
        kind={kind}
        prompt={{ stem: 'Pregunta', ...prompt } as Prompt}
        response={null}
        result={null}
        onCheck={onCheck}
      >
        <p>Sigue</p>
      </Player>,
    );
    const button = screen.getByRole('button', { name: /^(Comprobar|Enviar)/ });
    // Ordenar ya empieza con un orden; en los demás no se envía nada vacío
    if (!['order', 'critical_order', 'priority_order'].includes(kind))
      expect(button).toBeDisabled();
    await act(user);
    await user.click(button);
    expect(onCheck).toHaveBeenCalledWith(sends);
    expect(await screen.findByText('Porque sí.')).toBeInTheDocument();
    const answer = byTeacher.includes(kind) ? 'Un ejemplo de respuesta' : 'Respuesta correcta';
    if (kind === 'speak') expect(screen.queryByText(/Un ejemplo|correcta/)).toBeNull();
    else expect(screen.getByText(answer)).toBeInTheDocument();
    expect(screen.getByText('Sigue')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Comprobar|Enviar)/ })).toBeNull();
  },
);

it.each(Object.entries(kinds))('%s: su formulario abre vacío y con el ejemplo', (_, kind) => {
  const onChange = vi.fn();
  const view = render(<kind.Form value={kind.empty} onChange={onChange} errors={{}} />);
  view.rerender(<kind.Form value={kind.sample.content} onChange={onChange} errors={{}} />);
  expect(onChange).not.toHaveBeenCalled();
  expect(view.container.querySelectorAll('input, textarea, button').length).toBeGreaterThan(0);
});

const activity = (questions: ActivityState['questions']): ActivityState => ({
  attempt: 1,
  finished: false,
  percent: null,
  questions,
});
const single = (id: string) => ({
  id,
  kind: 'single',
  prompt: { stem: `Pregunta ${id}`, options: [chip('a'), chip('b'), chip('c')] },
  response: null,
  result: null,
});

it('el docente dibuja un circuito tocando puntos, y un inciso sigue al elemento si cambia de nombre', async () => {
  const user = userEvent.setup();
  const Form = (kinds.multi_part as (typeof kinds)[string]).Form;
  let now: unknown = kinds.multi_part?.empty;
  const view = render(<Form value={now} onChange={(next) => (now = next)} errors={{}} />);
  const redraw = () =>
    view.rerender(<Form value={now} onChange={(next) => (now = next)} errors={{}} />);
  const tap = async (name: string) => {
    await user.click(screen.getByRole('button', { name }));
    redraw();
  };

  await tap('Columna 1, fila 1');
  await tap('Columna 1, fila 3');
  await user.selectOptions(screen.getByLabelText('Qué vas a dibujar'), 'R');
  screen.getByRole('button', { name: 'Columna 1, fila 1' }).focus();
  await user.keyboard('{Enter}');
  screen.getByRole('button', { name: 'Columna 1, fila 3' }).focus();
  await user.keyboard(' ');
  redraw();
  expect(now).toMatchObject({
    elements: [
      { type: 'V', name: 'V1', from: [0, 0], to: [0, 2] },
      { type: 'R', name: 'R1', unit: 'Ω' },
    ],
  });
  await user.selectOptions(screen.getByLabelText('De qué elemento'), 'R1');
  redraw();
  fireEvent.change(screen.getAllByRole('textbox', { name: 'Nombre' })[1] as HTMLElement, {
    target: { value: 'Rx' },
  });
  redraw();
  expect(now).toMatchObject({ elements: [{}, { name: 'Rx' }], parts: [{ element: 'Rx' }] });
  await tap('Dar vuelta: Fuente de voltaje V1');
  expect(now).toMatchObject({ elements: [{ from: [0, 2], to: [0, 0] }, {}] });
  await tap('Deshacer el último');
  expect(now).toMatchObject({ elements: [{ name: 'V1' }] });
});

it('la actividad da una pista, descarta la opción y termina con el resultado', async () => {
  const user = userEvent.setup();
  const answer = 'POST /learn/courses/c/items/i/questions/q1';
  routes = {
    [answer]: () =>
      json({
        data: {
          result: {
            state: 'RETRY',
            fraction: 0,
            feedback: ['Eso es otra cosa.'],
            hint: 'Mira bien.',
            discarded: ['b'],
          },
          finished: false,
          percent: null,
        },
      }),
  };
  render(<Activity courseId="c" itemId="i" initial={activity([single('q1')])} />);
  await user.click(screen.getByRole('radio', { name: /B$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  expect(await screen.findByText('Mira bien.')).toBeInTheDocument();
  expect(document.activeElement).toHaveTextContent('Mira bien.');
  expect(screen.getByText('Eso es otra cosa.')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: /Descartada/ })).toBeDisabled();
  expect(screen.queryByText('Respuesta correcta')).toBeNull();

  routes[answer] = () =>
    json({
      data: {
        result: {
          state: 'CORRECT',
          fraction: 1,
          feedback: [],
          solution: { selected: 'a' },
          explanation: 'Así es.',
        },
        finished: true,
        percent: 100,
      },
    });
  await user.click(screen.getByRole('radio', { name: /A$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar otra vez' }));
  expect(await screen.findByText('¡Correcto!')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ver resultado' }));
  expect(screen.getByText('100 % bien')).toBeInTheDocument();
});

it('si se corta la conexión, el reintento lleva la misma clave', async () => {
  const user = userEvent.setup();
  routes = {};
  render(<Activity courseId="c" itemId="i" initial={activity([single('q1')])} />);
  await user.click(screen.getByRole('radio', { name: /A$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  await user.click(screen.getByRole('radio', { name: /B$/ }));
  await user.click(screen.getByRole('button', { name: 'Comprobar' }));
  await screen.findByRole('alert');
  const keys = calls.map((c) => (c.body as { key: string }).key);
  expect(keys).toHaveLength(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

const topic = {
  id: 't1',
  unit: 'Ciencias',
  title: 'El cuerpo',
  concept: '',
  questions: 0,
  before: [],
  can_change: true,
};
const row = (id: string, change = {}) => ({
  id,
  kind: 'single',
  stem: `Pregunta ${id}`,
  topic: 'El cuerpo',
  level: 1,
  status: 'PUBLISHED',
  has_changes: false,
  brought: false,
  can_change: true,
  ...change,
});
const page = (...data: unknown[]) =>
  json({ data, meta: { total: data.length, page: 1, pages: 1 } });

it('el docente crea una pregunta desde el ejemplo y ve los errores en su campo', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(),
    'POST /banks/b/questions': () =>
      json({ errors: { 'content.options.1.text': ['Escribe esta opción.'] } }, 422),
  };
  render(<BankView courseId="c" />);
  expect(await screen.findByText(/Todavía no hay preguntas/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Crear pregunta' }));
  await user.click(screen.getByRole('button', { name: 'Crear: Opción múltiple' }));
  // Empieza por un ejemplo, que se borra y se vuelve a poner
  expect(await screen.findByLabelText('Pregunta')).not.toHaveValue('');
  expect(await screen.findByRole('heading', { name: 'Así la reciben' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Borrar el ejemplo' }));
  expect(await screen.findByLabelText('Pregunta')).toHaveValue('');
  await user.click(screen.getByRole('button', { name: 'Llenar con un ejemplo' }));
  await user.click(screen.getByRole('button', { name: 'Publicar' }));
  expect(await screen.findByText('Escribe esta opción.')).toBeInTheDocument();
  expect(screen.getByLabelText('Opción 2')).toHaveAttribute('aria-invalid', 'true');

  routes['POST /banks/b/questions'] = () => json({ data: {} }, 201);
  routes['GET /banks/b/questions'] = () => page(row('q1'));
  await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
  expect(await screen.findByText('Pregunta q1')).toBeInTheDocument();
  const sent = calls.filter((c) => c.key === 'POST /banks/b/questions').map((c) => c.body);
  expect(sent[0]).toMatchObject({ kind: 'single', topic_id: 't1', level: null, publish: true });
  expect(sent[1]).toMatchObject({ publish: false });
});

it('la siguiente pregunta empieza en el tema de la anterior', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /bank': () =>
      json({
        data: { id: 'b', course_id: null, topics: [topic, { ...topic, id: 't2', title: 'Aire' }] },
      }),
    'GET /banks/b/questions': () => page(),
    'POST /banks/b/questions': () => json({ data: {} }, 201),
  };
  render(<BankView />);
  const start = async () => {
    await user.click(await screen.findByRole('button', { name: 'Crear pregunta' }));
    await user.click(screen.getByRole('button', { name: 'Crear: Opción múltiple' }));
    await screen.findByRole('button', { name: 'Publicar' });
  };
  await start();
  expect(screen.getByLabelText('Categoría')).toHaveValue('');
  await user.selectOptions(screen.getByLabelText('Categoría'), 't2');
  await user.click(screen.getByRole('button', { name: 'Publicar' }));
  await start();
  expect(screen.getByLabelText('Categoría')).toHaveValue('t2');
});

it('abre una categoría para practicar y avisa si tiene preguntas de examen', async () => {
  const user = userEvent.setup();
  const bank = (over: object) => ({
    id: 'b',
    course_id: null,
    can_open: true,
    topics: [{ ...topic, practice_open: false, tested: 2, no_level: 3, ...over }],
  });
  routes = {
    'GET /bank': () => json({ data: bank({}) }),
    'GET /banks/b/questions': () => page(),
    'PUT /topics/t1/practice': () => json({ data: bank({ practice_open: true }) }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('tab', { name: 'Categorías' }));
  expect(screen.getByText(/No abras las categorías de examen/)).toBeInTheDocument();
  expect(screen.queryByText(/^Ojo/)).not.toBeInTheDocument();
  const open = screen.getByRole('checkbox', { name: 'Abierto para practicar: El cuerpo' });
  expect(open).not.toBeChecked();
  await user.click(open);
  expect(await screen.findByText(/^Ojo: 2 preguntas están/)).toBeInTheDocument();
  expect(screen.getByText(/^3 preguntas no tienen nivel/)).toBeInTheDocument();
  expect(open).toBeChecked();
  expect(calls.find((c) => c.key === 'PUT /topics/t1/practice')?.body).toEqual({ open: true });
});

const taken = (number: number, over: object = {}) => ({
  number,
  line: null,
  name: `Pregunta ${String(number)}`,
  kind: 'single',
  topic: 'Geometría',
  notes: [],
  before: '',
  kept: [],
  images: 0,
  traits: [],
  print: `huella-${String(number)}`,
  shown: {
    stem: `¿Traída ${String(number)}?`,
    case: '',
    explanation: '',
    lines: [
      { text: 'Bien', right: true },
      { text: 'Mal', right: false },
    ],
  },
  id: `n${String(number)}`,
  preview: null,
  ...over,
});
const found = (over: object = {}) => ({
  saved: false,
  published: true,
  ready: [],
  errors: [],
  repeated: 0,
  repeats: [],
  replaced: 0,
  new_topics: [],
  images: 0,
  ...over,
});
const imports = () =>
  calls.filter((c) => c.key === 'POST /banks/b/import').map((c) => c.body as FormData);

/** Los que se subieron, con lo que se leyó de cada uno. El que no está aquí no se pudo leer. */
const onServer = (results: Record<string, unknown>, waiting: string[] = []) => {
  const names = [...waiting];
  return {
    'POST /banks/b/readings': (body?: unknown) => {
      const { name } = (body as FormData).get('file') as File;
      names.push(name);
      return json({ data: { id: name } }, 201);
    },
    'GET /banks/b/readings': () =>
      json({
        data: names.map((name) =>
          name in results
            ? { id: name, name, state: 'READ', problem: null }
            : { id: name, name, state: 'FAILED', problem: 'Está roto.' },
        ),
      }),
    ...Object.fromEntries(
      Object.entries(results).map(([name, data]) => [
        `GET /banks/b/readings/${name}`,
        () => json({ data }),
      ]),
    ),
    'DELETE /banks/b/readings': () => new Response(null, { status: 204 }),
  };
};

it('quien salió de la página encuentra sus archivos ya leídos al volver', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic], readings: 2 } }),
    'GET /banks/b/questions': () => page(),
    ...onServer({ 'a.txt': found({ ready: [taken(1), taken(2)] }) }, ['a.txt', 'b.txt']),
  };
  render(<BankView />);
  expect(
    await screen.findByText('Tienes 2 archivos de preguntas por revisar.'),
  ).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Revisar' }));
  await vi.waitFor(() =>
    expect(screen.getByText('Se guardarán', { selector: 'dt' }).nextSibling).toHaveTextContent('2'),
  );
  expect(screen.getByText('Está roto.')).toBeInTheDocument();
  // Empezar de nuevo también los borra del servidor
  await user.click(screen.getByRole('button', { name: 'Empezar de nuevo' }));
  expect(calls.at(-1)).toMatchObject({
    key: 'DELETE /banks/b/readings',
    body: { ids: ['a.txt', 'b.txt'] },
  });
});

it('sube varios archivos: uno que falla no detiene a los demás, y nada se guarda hasta aceptarlo', async () => {
  const user = userEvent.setup();
  localStorage.clear();
  const unread = {
    number: 4,
    line: 9,
    name: '¿Y esta?',
    message: 'No marcaste la correcta: pon un asterisco (*) en su línea.',
    before: '¿Y esta?\n- Una\n- Otra',
  };
  const first = found({
    ready: [
      taken(1, {
        traits: ['NO_CASE', 'NO_OPENING'],
        images: 1,
        before: 'A) Bien B) Mal ANSWER: A',
        kept: ['FORMULA'],
        preview: {
          kind: 'single',
          prompt: { stem: 'Mira la figura', options: [{ id: 'x', text: 'Bien' }] },
        },
      }),
      taken(2, { traits: ['LAST'], notes: ['La opción E estaba vacía. Se quitó.'] }),
      taken(3, { traits: ['NO_OPENING'] }),
    ],
    errors: [unread],
    repeated: 1,
    repeats: [{ number: 5, line: null, name: 'Vieja' }],
    new_topics: ['Mate › Geometría'],
    import: 'i1',
    images: 1,
  });
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(),
    'POST /banks/b/import': (body) => {
      const sent = body as FormData;
      if (sent.get('reading') === 'otro.txt') return json({ data: found({ ready: [taken(1)] }) });
      return json({
        data: sent.has('reading') ? { ...first, saved: sent.get('save') === '1' } : found(),
      });
    },
    ...onServer({ 'banco.xml': first, 'otro.txt': found({ ready: [taken(1)], people: true }) }),
    'POST /banks/b/questions/several': () => json({ data: { done: 1, not_mine: 0, in_use: 0 } }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Traer preguntas' }));
  // La primera vez se abre la guía
  expect(screen.getByRole('tab', { name: 'Guía' })).toHaveAttribute('aria-selected', 'true');
  await user.click(screen.getByRole('button', { name: 'Subir archivos' }));
  await user.upload(screen.getByLabelText('Elegir archivos', { selector: 'input' }), [
    new File(['x'], 'roto.xml'),
    new File(['x'], 'banco.xml'),
    new File(['x'], 'otro.txt'),
  ]);

  // La misma en dos archivos es repetida
  const figure = (name: string) => screen.getByText(name, { selector: 'dt' }).nextSibling;
  await vi.waitFor(() => expect(figure('Encontradas')).toHaveTextContent('6'));
  expect(figure('Se guardarán')).toHaveTextContent('3');
  expect(figure('Por revisar')).toHaveTextContent('1');
  expect(figure('Repetidas')).toHaveTextContent('2');
  expect(screen.getByText('Está roto.')).toBeInTheDocument();
  // Todas las categorías nuevas, y cada una se puede cambiar antes de crearla
  expect(screen.getByRole('heading', { name: 'Se creará 1 categoría' })).toBeInTheDocument();
  await user.clear(screen.getByLabelText('Nombre de «Mate › Geometría»'));
  await user.type(screen.getByLabelText('Nombre de «Mate › Geometría»'), 'Figuras');
  expect(screen.getByText(/Traía nombres o notas de personas/)).toHaveTextContent('otro.txt:');
  expect(imports().every((b) => b.get('save') === null)).toBe(true);

  // Cómo venía y cómo la verá el alumno, sin poder responderla
  await user.click(screen.getByRole('button', { name: 'Ver: Se guardarán' }));
  const seen = within(screen.getByRole('dialog'));
  expect(seen.getByText('A) Bien B) Mal ANSWER: A')).toBeInTheDocument();
  expect(seen.getByText('Mira la figura').closest('[inert]')).not.toBeNull();
  expect(seen.getByText('Fórmula conservada')).toBeInTheDocument();
  expect(seen.queryByRole('button', { name: 'Comprobar' })).toBeNull();
  await user.click(seen.getByRole('button', { name: 'Cerrar' }));

  // Quien siguió en otra pestaña se entera de que ya terminó
  await user.click(screen.getByRole('tab', { name: 'Subir archivos' }));
  expect(screen.getByRole('status')).toHaveTextContent('Terminamos de leer 3 archivos.');
  await user.click(screen.getByRole('button', { name: 'Ver cómo llegaron' }));
  expect(screen.queryByText('Terminamos de leer 3 archivos.')).toBeNull();

  // Solo falta decir de quién son las imágenes: el nivel no hace falta
  const save = screen.getByRole('button', { name: 'Guardar 3 de 6' });
  expect(save).toBeDisabled();
  await user.type(screen.getByLabelText('Quién las hizo'), 'Rosa');
  expect(save).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Licencia'), 'OWN');
  expect(save).toBeEnabled();

  await user.click(screen.getByRole('button', { name: /^Ver: 1 pregunta menciona un caso/ }));
  await user.type(screen.getByLabelText('Texto del caso'), 'Una empresa.');
  expect(screen.getByRole('checkbox', { name: '¿Traída 1?' })).toBeChecked();
  await user.click(screen.getByRole('button', { name: 'Listo' }));
  // El «¿» se acepta una por una
  await user.click(screen.getByRole('button', { name: /^Ver: A 2 les falta/ }));
  expect(screen.getByRole('checkbox', { name: '¿Traída 1?' })).not.toBeChecked();
  await user.click(screen.getByRole('checkbox', { name: '¿Traída 3?' }));
  await user.click(screen.getByRole('button', { name: 'Listo' }));

  expect(screen.getByRole('checkbox', { name: /^Publicarlas al guardar/ })).toBeChecked();
  await user.click(save);
  expect(await screen.findByText('3 preguntas guardadas y listas para usar')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Deshacer' })).toBeVisible();
  const sent = imports().at(-1);
  // Ya está en el servidor: no se sube otra vez
  expect(sent?.get('reading')).toBe('banco.xml');
  expect(sent?.get('file')).toBeNull();
  expect(calls.find((c) => c.key === 'DELETE /banks/b/readings')?.body).toEqual({
    ids: ['roto.xml', 'otro.txt'],
  });
  expect(sent?.get('level')).toBeNull();
  expect(sent?.get('publish')).toBe('1');
  expect(JSON.parse(String(sent?.get('places')))).toEqual({
    'Mate › Geometría': { title: 'Figuras' },
  });
  expect(sent?.get('repeated')).toBe('skip');
  expect(sent?.get('image_author')).toBe('Rosa');
  expect(sent?.get('case')).toBe('Una empresa.');
  expect(sent?.getAll('case_for[]')).toEqual(['1']);
  expect(sent?.getAll('openings[]')).toEqual(['3']);

  // La que falta se corrige escribiendo
  await user.click(screen.getByRole('button', { name: 'Corregir: ¿Y esta?' }));
  expect(screen.getByLabelText('Preguntas')).toHaveValue(unread.before);
  await user.click(screen.getByRole('tab', { name: 'Revisar' }));
  expect(screen.queryByRole('button', { name: /^Corregir/ })).toBeNull();

  routes['GET /banks/b/questions'] = () =>
    page(
      row('q1', { status: 'DRAFT' }),
      row('q2', { status: 'DRAFT' }),
      row('q3', { status: 'DRAFT', can_change: false }),
    );
  await user.click(screen.getByRole('button', { name: 'Ver las preguntas' }));
  const all = await screen.findByRole('checkbox', { name: 'Elegir las de esta página' });
  expect(screen.queryByRole('checkbox', { name: 'Elegir: Pregunta q3' })).toBeNull();
  await user.click(all);
  await user.click(screen.getByRole('checkbox', { name: 'Elegir: Pregunta q2' }));
  await user.click(screen.getByRole('button', { name: 'Publicar el borrador' }));
  const several = () => calls.filter((c) => c.key === 'POST /banks/b/questions/several').at(-1);
  await vi.waitFor(() => expect(several()?.body).toEqual({ do: 'publish', question_ids: ['q1'] }));
  expect(await screen.findByText('Listo: 1 pregunta.')).toBeInTheDocument();
});

it('los borradores se publican todos de una vez, sin buscar un filtro, y lo elegido puede ser todo lo del filtro', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () =>
      json({
        data: [row('q1', { status: 'DRAFT', level: null }), row('q2')],
        meta: { total: 100, page: 1, pages: 4, drafts: 60 },
      }),
    'POST /banks/b/questions/several': () => json({ data: { done: 60, not_mine: 2, in_use: 1 } }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Publicar las 60' }));
  const bodies = () =>
    calls.filter((c) => c.key === 'POST /banks/b/questions/several').map((c) => c.body);
  expect(bodies().at(-1)).toEqual({ do: 'publish', question_ids: null });
  await screen.findByText('Listo: 60 preguntas.');

  await user.click(screen.getByRole('checkbox', { name: 'Elegir las de esta página' }));
  await user.click(screen.getByRole('button', { name: 'Elegir las 100' }));
  await user.click(screen.getByRole('button', { name: 'Quitar' }));
  await user.click(screen.getByRole('button', { name: 'Sí, quitar' }));
  expect(bodies().at(-1)).toEqual({ do: 'remove', question_ids: null });
  expect(await screen.findByText(/1 está en uso y se quedó/)).toBeInTheDocument();
});

it('escribe o pega, y ve cómo quedan mientras lo hace', async () => {
  const user = userEvent.setup();
  localStorage.setItem('traer-preguntas-guia', '1');
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(),
    'POST /banks/b/import': (body) =>
      json({
        data: found({
          saved: (body as FormData).get('save') === '1',
          ready: [
            taken(1, {
              shown: { ...taken(1).shown, case: 'Una empresa.', explanation: 'Porque sí' },
            }),
            taken(3, {
              kind: 'essay',
              shown: { ...taken(3).shown, case: 'Una empresa.', lines: [] },
            }),
          ],
          errors: [
            { number: 2, line: 7, name: '¿Cuál?', message: 'Tiene una sola opción.', before: '' },
          ],
        }),
      }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Traer preguntas' }));
  const area = screen.getByLabelText('Preguntas');
  expect((area as HTMLTextAreaElement).value).toContain('Tema: Seguridad en el trabajo');
  // El ejemplo no se guarda por descuido
  expect(await screen.findByText('2 listas')).toBeInTheDocument();
  expect(screen.getByText(/Es un ejemplo/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Guardar/ })).toBeNull();

  await user.click(area);
  await user.paste('¿Una?\n* Sí\n- No');
  expect(area).toHaveValue('¿Una?\n* Sí\n- No');
  const save = await screen.findByRole('button', { name: 'Guardar las 2 listas' });
  await vi.waitFor(() => expect(save).toBeEnabled());
  expect(screen.getAllByText('Una empresa.')).toHaveLength(1);
  expect(screen.getByText('Línea 7:')).toBeInTheDocument();
  expect(screen.getByText('1 por corregir')).toBeInTheDocument();
  expect(screen.getByText(/La califica el docente/)).toBeInTheDocument();
  await user.click(save);
  expect(await screen.findByText('2 preguntas guardadas y listas para usar')).toBeInTheDocument();
  expect(
    imports()
      .find((b) => b.get('save') === '1')
      ?.get('text'),
  ).toBe('¿Una?\n* Sí\n- No');
});

it('el enunciado lleva su caso y sus figuras, y una explicación vacía no se anuncia', async () => {
  const image = (id: string) => ({
    image: { id, ratio: 1.5, url: `/${id}.webp`, alt: `Foto ${id}` },
  });
  render(
    <Player
      kind="single"
      prompt={{
        stem: 'Mira\n\n[[figura 2]]\n\n¿Cuánto es \\(\\frac{1}{2}\\)?',
        case: 'Una empresa de agua.',
        figures: [image('a'), image('b')],
        options: [{ id: 'x', text: '\\(x^2\\)' }],
      }}
      response={{ selected: 'x' }}
      result={{
        state: 'WRONG',
        fraction: 0,
        feedback: [],
        solution: { selected: 'x' },
        explanation: '',
      }}
      onCheck={() => Promise.reject(new Error('no'))}
    />,
  );
  await vi.waitFor(() => expect(document.querySelector('mfrac')).not.toBeNull());
  expect(screen.getByText('Una empresa de agua.')).toBeInTheDocument();
  // La segunda va donde la nombra el texto; la otra, al final
  expect(screen.getAllByRole('img').map((x) => x.getAttribute('alt'))).toEqual([
    'Foto b',
    'Foto a',
  ]);
  expect(document.body.textContent).not.toContain('[[figura');
  expect(document.querySelectorAll('msup').length).toBe(2);
  expect(screen.queryByText('Retroalimentación')).toBeNull();

  // Al tocarla se amplía, y no envía la respuesta
  await userEvent.click(screen.getByRole('button', { name: 'Ampliar: Foto b' }));
  expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('alt', 'Foto b');
  await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each([
  [false, false, 2],
  [true, false, 1],
  [false, true, 1],
])(
  'las opciones cortas van en columnas, menos para los más pequeños',
  (child, plainly, columns) => {
    const options = [
      { id: 'a', text: 'Lima' },
      { id: 'b', text: 'Cusco' },
    ];
    render(
      <ChildContext value={child}>
        <PlainContext value={plainly}>
          <Player
            kind="single"
            prompt={{ stem: '¿Capital?', options }}
            response={null}
            result={null}
            onCheck={() => Promise.reject(new Error('no'))}
          />
          <Player
            kind="tf"
            prompt={{
              stem: 'Di si es verdad.',
              statements: [{ id: 's', text: 'El sol es frío.' }],
            }}
            response={null}
            result={null}
            onCheck={() => Promise.reject(new Error('no'))}
          />
        </PlainContext>
      </ChildContext>,
    );
    expect(screen.getAllByRole('group')[0]?.className.includes('auto-fit')).toBe(columns === 2);
    expect(screen.getByText('Falso').className.includes('flex-col')).toBe(columns === 2);
  },
);

it('una pregunta de otro docente se abre solo para verla', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1', { can_change: false })),
    'GET /questions/q1': () =>
      json({
        data: {
          id: 'q1',
          bank_id: 'b',
          topic_id: 't1',
          level: 2,
          status: 'PUBLISHED',
          version: 1,
          has_changes: false,
          can_change: false,
          used_in: ['Biología'],
          kind: 'single',
          ...kinds.single?.sample,
        },
      }),
  };
  render(<BankView />);
  await screen.findByText('Pregunta q1');
  expect(screen.queryByRole('button', { name: /^Quitar/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Abrir: Pregunta q1' }));
  expect(await screen.findByText('Se usa en: Biología.')).toBeInTheDocument();
  expect(screen.getByLabelText('Pregunta')).toBeDisabled();
  expect(screen.queryByRole('button', { name: /Publicar|Guardar/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Probar como alumno' })).toBeEnabled();
});

it('el banco avisa si no se pudo abrir', async () => {
  routes = {};
  render(<BankView />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Revisa tu conexión');
});

it('la actividad se arma con preguntas publicadas y sin repetir', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1'), row('q2')),
  };
  const onChange = vi.fn();
  const picked: Picked[] = [{ id: 'q1', kind: 'single', stem: 'Pregunta q1' }];
  render(<QuestionPicker courseId="c" picked={picked} onChange={onChange} />);
  await user.click(await screen.findByRole('button', { name: 'Agregar: Pregunta q2' }));
  expect(screen.queryByRole('button', { name: 'Agregar: Pregunta q1' })).toBeNull();
  expect(onChange).toHaveBeenCalledWith([
    ...picked,
    { id: 'q2', kind: 'single', stem: 'Pregunta q2' },
  ]);
  expect(calls.some((c) => c.url.includes('status=PUBLISHED'))).toBe(true);
});

it('lo que se trae desde el selector queda elegido, y al deshacerlo sale y dice cuántas se quedaron', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1')),
    'GET /banks/b/readings': () => json({ data: [] }),
    'DELETE /banks/b/imports/i1': () => json({ data: { gone: 1, kept: 1 } }),
    'POST /banks/b/import': (body) => {
      const save = (body as FormData).get('save') === '1';
      return json({
        data: found({
          saved: save,
          import: save ? 'i1' : null,
          new_topics: ['Lengua'],
          ready: [taken(1), taken(2, { kind: 'memory_pairs' })],
        }),
      });
    },
  };
  const onSubmit = vi.fn();
  let now: Picked[] = [];
  function Form() {
    const [picked, setPicked] = useState<Picked[]>([]);
    now = picked;
    return (
      <form onSubmit={onSubmit}>
        <QuestionPicker courseId="c" games={false} picked={picked} onChange={setPicked} />
      </form>
    );
  }
  render(<Form />);
  await user.click(await screen.findByRole('button', { name: 'Traer preguntas' }));
  // Empieza donde se suben los archivos; escribirlas pide lo mismo que un archivo
  expect(await screen.findByRole('tab', { name: 'Subir archivos' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await user.click(screen.getByRole('tab', { name: 'Escribir o pegar' }));
  await user.click(screen.getByLabelText('Preguntas'));
  await user.paste('¿Una?\n* Sí\n- No');
  const name = await screen.findByLabelText('Nombre de «Lengua»');
  await user.clear(name);
  await user.type(name, 'Lenguaje');
  expect(screen.getByRole('checkbox', { name: /Publicarlas al guardar/ })).toBeChecked();
  const save = screen.getByRole('button', { name: 'Guardar las 2 listas' });
  await vi.waitFor(() => expect(save).toBeEnabled());
  await user.click(save);

  // Vuelve sola, con la que sirve ya elegida
  expect(await screen.findByText(/Quedaron elegidas 1 de 2/)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(now.map((q) => q.id)).toEqual(['n1']);
  expect(
    imports()
      .find((b) => b.get('save') === '1')
      ?.get('places'),
  ).toBe('{"Lengua":{"title":"Lenguaje"}}');
  await user.click(screen.getByRole('button', { name: 'Deshacer' }));
  await user.click(screen.getByRole('button', { name: 'Sí, deshacer' }));
  expect(
    await screen.findByText('Se quitó 1 pregunta. 1 ya está en uso y se quedó.'),
  ).toBeInTheDocument();
  expect(now).toEqual([]);
  expect(onSubmit).not.toHaveBeenCalled();
});

it('sin exportar en el plan, el botón dice el motivo antes', async () => {
  routes = {
    'GET /bank': () =>
      json({ data: { id: 'b', course_id: null, topics: [topic], can_export: false } }),
    'GET /banks/b/questions': () => page(row('q1')),
  };
  render(<BankView />);
  expect(await screen.findByRole('button', { name: 'Exportar' })).toBeDisabled();
  expect(screen.getByText('Tu plan no incluye exportar el banco.')).toBeInTheDocument();
});

it('se descarga en Excel, que llega en base64', async () => {
  const user = userEvent.setup();
  const saved: Blob[] = [];
  URL.createObjectURL = (blob) => {
    saved.push(blob as Blob);
    return 'blob:excel';
  };
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1')),
    'GET /banks/b/export': () =>
      json({
        data: {
          name: 'preguntas.xlsx',
          text: btoa('PK\u00ff'),
          base64: true,
          count: 1,
          left_out: {},
        },
      }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Exportar' }));
  await user.selectOptions(screen.getByLabelText('Formato'), 'xlsx');
  await user.click(screen.getByRole('button', { name: 'Descargar' }));
  await screen.findByText('Se descargó 1 pregunta.');
  expect(calls.some((c) => c.url.includes('format=xlsx'))).toBe(true);
  expect(saved[0]?.size).toBe(3);
});

it('el camino de una categoría se dice una sola vez', () => {
  expect(categoryPath({ unit: 'Física', title: 'Física' })).toBe('Física');
  expect(categoryPath({ unit: 'Física', title: 'Ondas' })).toBe('Física › Ondas');
  expect(categoryPath({ path: 'Física › Mecánica › Ondas', unit: 'Física', title: 'Ondas' })).toBe(
    'Física › Mecánica › Ondas',
  );
});

it('un PDF dice cuánto cuesta antes de leerlo con IA, y lo leído se revisa como cualquier archivo', async () => {
  const user = userEvent.setup();
  localStorage.clear();
  sessionStorage.clear();
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(),
    'GET /ai/credits': () => json({ data: { open: true, balance: 25, tariff: { QUESTION: 1 } } }),
    'POST /ai/read': () => json({ data: { id: 'j1' } }, 201),
    'GET /ai/jobs/j1': () =>
      json({
        data: {
          id: 'j1',
          done: true,
          charged: 2,
          problem: null,
          exam: { text: 'Uno', count: 2, figures: 1, more: false, people: false, images: false },
        },
      }),
    'POST /banks/b/import': () => json({ data: found({ ready: [taken(1), taken(2)] }) }),
  };
  const view = render(
    <TemplateContext value={{ ...PLAIN, ai: true }}>
      <BankView />
    </TemplateContext>,
  );
  await user.click(await screen.findByRole('button', { name: 'Traer preguntas' }));
  await user.click(screen.getByRole('button', { name: 'Subir archivos' }));
  await user.upload(screen.getByLabelText('Elegir archivos', { selector: 'input' }), [
    new File(['x'], 'examen.pdf'),
  ]);
  expect(await screen.findByText(/Se cobra 1 crédito por pregunta/)).toHaveTextContent(
    '20 créditos como máximo. Tienes 25.',
  );
  expect(imports()).toHaveLength(0);
  // Si pide más de lo que alcanza, no se manda
  await user.selectOptions(screen.getByLabelText('Preguntas por archivo'), '30');
  expect(screen.getByRole('button', { name: 'Leer con IA' })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Preguntas por archivo'), '10');
  await user.click(screen.getByRole('button', { name: 'Leer con IA' }));
  await vi.waitFor(() =>
    expect(screen.getByText('Se guardarán', { selector: 'dt' }).nextSibling).toHaveTextContent('2'),
  );
  expect(screen.getByText(/1 pregunta necesita una figura/)).toHaveTextContent('Costó 2 créditos.');
  expect((imports()[0]?.get('file') as File).name).toBe('examen.txt');

  // Salir sin guardar no pierde lo que ya se pagó
  view.unmount();
  render(
    <TemplateContext value={{ ...PLAIN, ai: true }}>
      <BankView />
    </TemplateContext>,
  );
  await user.click(await screen.findByRole('button', { name: 'Traer preguntas' }));
  await vi.waitFor(() =>
    expect(screen.getByText('Se guardarán', { selector: 'dt' }).nextSibling).toHaveTextContent('2'),
  );
  expect(calls.filter((c) => c.key === 'POST /ai/read')).toHaveLength(1);
});

const looked = (id: string, change = {}) => ({
  id,
  kind: 'single',
  prompt: {
    stem: `Enunciado completo de ${id}`,
    options: [
      { id: 'x', text: 'Lima' },
      { id: 'y', text: 'Cusco' },
    ],
  },
  solution: { selected: 'x' },
  explanation: 'Porque es la capital.',
  hint: '',
  topic: 'El cuerpo',
  level: 1,
  status: 'PUBLISHED',
  number: 1,
  versions: 1,
  course_id: null,
  can_change: true,
  ...change,
});

it('desde el banco se lee una pregunta con su respuesta, se pasa a la de la otra página y se edita', async () => {
  const user = userEvent.setup();
  const all = Array.from({ length: 31 }, (_, i) => row(`q${String(i + 1)}`));
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => {
      const second = calls.at(-1)?.url.includes('page=2');
      return json({
        data: second ? all.slice(30) : all.slice(0, 30),
        meta: { total: 31, page: second ? 2 : 1, pages: 2 },
      });
    },
    'GET /questions/q30/look': () => json({ data: looked('q30') }),
    'GET /questions/q31/look': () => {
      const other = calls.at(-1)?.url.includes('number=2');
      return json({ data: looked('q31', { number: other ? 2 : 1, versions: 50 }) });
    },
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Ver: Pregunta q30' }));
  const window = () => within(screen.getByRole('dialog', { name: /^Pregunta \d+ de 31$/ }));
  const stem = await screen.findByText('Enunciado completo de q30');
  // Solo se mira
  expect(stem.closest('[inert]')).not.toBeNull();
  expect(window().getByText('Porque es la capital.')).toBeVisible();
  expect(
    window().getByRole('heading', { name: 'Respuesta correcta' }).parentElement,
  ).toHaveTextContent('Lima');
  expect(window().queryByRole('button', { name: 'Comprobar' })).toBeNull();
  expect(window().queryByText(/^Versión/)).toBeNull();

  await user.click(window().getByRole('button', { name: 'Siguiente' }));
  expect(await screen.findByText('Enunciado completo de q31')).toBeVisible();
  expect(screen.getByRole('dialog', { name: 'Pregunta 31 de 31' })).toBeVisible();
  expect(window().getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  expect(window().getByText('Versión 1 de 50.')).toBeVisible();
  await user.click(window().getByRole('button', { name: 'Ver otra versión' }));
  expect(await window().findByText('Versión 2 de 50.')).toBeVisible();

  routes['GET /questions/q31'] = () => json({}, 500);
  await user.click(window().getByRole('button', { name: 'Editar' }));
  expect(calls.at(-1)?.key).toBe('GET /questions/q31');
});

it('al elegir para un examen también se leen, las ofrecidas y las elegidas', async () => {
  const user = userEvent.setup();
  routes = {
    'GET /courses/c/bank': () => json({ data: { id: 'b', course_id: 'c', topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1'), row('q2'), row('q3')),
    'GET /questions/q1/look': () => json({ data: looked('q1') }),
    'GET /questions/q2/look': () => json({ data: looked('q2') }),
  };
  const onChange = vi.fn();
  render(
    <QuestionPicker
      courseId="c"
      picked={[{ id: 'q1', kind: 'single', stem: 'Pregunta q1' }]}
      onChange={onChange}
    />,
  );
  await user.click(await screen.findByRole('button', { name: 'Ver: Pregunta q2' }));
  expect(await screen.findByText('Enunciado completo de q2')).toBeVisible();
  expect(screen.getByRole('dialog', { name: 'Pregunta 1 de 2' })).toBeVisible();
  // La que reciben los alumnos, no la que se está escribiendo
  expect(calls.at(-1)?.url).toContain('published=1');
  await user.click(screen.getByRole('button', { name: 'Cerrar' }));
  await user.click(screen.getByRole('button', { name: 'Ver: Pregunta q1' }));
  expect(await screen.findByText('Enunciado completo de q1')).toBeVisible();
  expect(onChange).not.toHaveBeenCalled();
});

it('al quitar varias dice cuáles se quedaron y dónde están', async () => {
  const user = userEvent.setup();
  const stayed = [
    { stem: '¿Cuánto es 3 por 7?', where: ['«Parcial» de «Álgebra»', 'el simulacro «Marzo»'] },
    { stem: '¿Y 2 por 2?', where: [] },
  ];
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic] } }),
    'GET /banks/b/questions': () => page(row('q1'), row('q2')),
    'POST /banks/b/questions/several': () =>
      json({ data: { done: 94, not_mine: 0, in_use: 6, stayed } }),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('checkbox', { name: 'Elegir las de esta página' }));
  await user.click(screen.getByRole('button', { name: 'Quitar' }));
  await user.click(screen.getByRole('button', { name: 'Sí, quitar' }));
  expect(await screen.findByText(/^Listo: 94 preguntas\. 6 están en uso/)).toBeVisible();
  expect(screen.getByText('¿Cuánto es 3 por 7?')).toBeVisible();
  expect(screen.getByText('Está en «Parcial» de «Álgebra», el simulacro «Marzo».')).toBeVisible();
  expect(screen.getByText('Ya se usó con alumnos.')).toBeVisible();
  expect(screen.getByText('Y 4 más.')).toBeVisible();
});

it('cien preguntas traídas se revisan por páginas, numeradas, y un consejo abre en la suya', async () => {
  const user = userEvent.setup();
  localStorage.setItem('traer-preguntas-guia', '1');
  const stem = (n: number) => `¿Enunciado ${String(n)}?`;
  const ready = Array.from({ length: 100 }, (_, i) =>
    taken(i + 1, {
      traits: i === 76 ? ['LAST'] : [],
      shown: { stem: stem(i + 1), case: '', explanation: '', lines: [] },
    }),
  );
  routes = {
    'GET /bank': () => json({ data: { id: 'b', course_id: null, topics: [topic], readings: 1 } }),
    'GET /banks/b/questions': () => page(),
    ...onServer({ 'a.txt': found({ ready }) }, ['a.txt']),
  };
  render(<BankView />);
  await user.click(await screen.findByRole('button', { name: 'Revisar' }));
  await user.click(await screen.findByRole('button', { name: 'Ver: Se guardarán' }));
  const window = within(screen.getByRole('dialog'));
  expect(window.getByText('Pregunta 17 de 100')).toBeVisible();
  expect(window.getAllByText('Pregunta 1 a 30 de 100')).toHaveLength(2);
  expect(window.queryByText(stem(31))).toBeNull();
  await user.click(window.getAllByRole('button', { name: 'Siguiente' })[0] as HTMLElement);
  expect(window.getByText(stem(31))).toBeVisible();
  await user.type(window.getByLabelText('Ir a la pregunta'), '100{Enter}');
  expect(window.getByText(stem(100)).closest('[tabindex="-1"]')).toHaveFocus();
  expect(window.getAllByText('Pregunta 91 a 100 de 100')).toHaveLength(2);
  // Buscar no es escribir: cierra sin preguntar
  await user.click(window.getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).toBeNull();

  await user.click(screen.getByRole('button', { name: /^Ver: 1 termina en/ }));
  expect(screen.getByText(stem(77)).closest('[tabindex="-1"]')).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Pregunta 77 de 100' })).toHaveAttribute(
    'aria-current',
    'true',
  );
});
