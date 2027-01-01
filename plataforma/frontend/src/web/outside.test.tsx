import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CourseList } from '../courses/CourseList';
import { NewCourse } from '../courses/setup/NewCourse';
import { Outside } from '../courses/setup/Outside';
import type { WebCourse } from '../sales/api';
import { PlanTable } from '../sales/PlanTable';
import { groundOf } from '../theme/brand';
import { contrast } from '../theme/contrast';
import type { Page, Section, Shown, Stock } from './api';
import { Courses } from './Courses';
import { Design } from './Design';
import { PublicPage } from './PublicPage';
import { CARDS, newSection } from './sections';
import { SectionForm } from './SectionForm';

const course = (more: Partial<WebCourse> = {}): WebCourse => ({
  id: 'c1',
  title: 'Costura',
  summary: 'Aprende a coser.',
  cover: null,
  sections: [{ title: 'Puntadas', items: 2 }],
  free: 0,
  price: '80.00',
  parts: 1,
  featured: false,
  closed: null,
  ...more,
});
const stock = (more: Partial<Stock> = {}): Stock => ({
  sells: true,
  courses: [course()],
  bundles: [],
  plans: [],
  campuses: [],
  ...more,
});
const cards = (one: Partial<WebCourse>, show?: Shown[], more: Partial<Stock> = {}) =>
  render(
    <Courses
      stock={stock({ courses: [course(one)], ...more })}
      all
      whatsapp="51999888777"
      onAsk={vi.fn()}
      onBuy={vi.fn()}
      {...(show && { show })}
    />,
  );

let calls: { key: string; body: unknown }[];
beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : null });
    const one = { id: 'a', title: 'Costura', students: 0, published: true, has_changes: false };
    const data =
      key === 'GET /courses'
        ? {
            data: [
              { ...one, state: 'ACTIVE', is_public: true },
              { ...one, id: 'b', title: 'Bordado', state: 'ACTIVE', is_public: false },
              { ...one, id: 'z', title: 'Tejido', state: 'DRAFT', is_public: true },
              // Filtra el servidor: en la página solo están los visibles
            ].filter((c) => !url.includes('state=WEB') || (c.is_public && c.state === 'ACTIVE')),
            categories: [],
          }
        : key === 'GET /course-categories'
          ? { data: [] }
          : { data: { id: 'n1', sections: [] } };
    return Promise.resolve(new Response(JSON.stringify(data)));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

it('un curso en cuotas dice en una línea desde cuánto y el total, sin calendario ni avisos', () => {
  cards({ price: '300.00', parts: 6, modules: { start: '100.00', total: '300.00' } });
  expect(screen.getByText(/en total/).textContent.replace(/\u00a0/g, ' ')).toBe(
    'Desde S/ 100.00 para empezar · S/ 300.00 en total: inicial y 5 cuotas',
  );
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByText(/Así lo verá quien compra|No abre nada nuevo/)).toBeNull();
});

it('la cuota que no abre nada solo se le señala a quien configura', () => {
  const parts = [{ part: 1, due_on: '2027-01-10', amount: '100.00', opens: [] }];
  render(<PlanTable parts={parts} total={null} />);
  expect(screen.queryByText('No abre nada nuevo')).toBeNull();
  cleanup();
  render(<PlanTable parts={parts} total={null} checks />);
  expect(screen.getByText('No abre nada nuevo')).toBeVisible();
});

it('sin precio se pide o se pregunta, y no se compra; sin ventas, solo WhatsApp', () => {
  cards({ price: null, buy: false });
  expect(screen.getByRole('button', { name: 'Me interesa: Costura' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Preguntar por WhatsApp: Costura' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /^Comprar/ })).toBeNull();
  expect(screen.queryByText(/S\//)).toBeNull();
  cleanup();
  cards({ price: null, buy: false }, undefined, { sells: false });
  expect(screen.queryByRole('button', { name: /^Me interesa/ })).toBeNull();
  expect(screen.getByRole('link', { name: 'Preguntar por WhatsApp: Costura' })).toBeVisible();
});

it('la tarjeta dice quién dicta el curso, y la ficha académica no habla de precios', () => {
  const one = { teachers: ['Rosa Quispe', 'Luis Paz'], hours: 40, certificate: true };
  cards(one);
  expect(screen.queryByText(/Rosa Quispe/)).toBeNull();
  cleanup();
  cards(one, CARDS.ACADEMIC);
  expect(screen.getByText('Docentes: Rosa Quispe, Luis Paz')).toBeVisible();
  expect(screen.queryByText(/S\//)).toBeNull();
});

it('con un toque la tarjeta queda armada, y se puede ajustar', async () => {
  const change = vi.fn();
  const section = newSection('COURSES', 'courses');
  const form = (now: Section) => (
    <SectionForm section={now} images sells error={() => undefined} onChange={change} />
  );
  const { rerender } = render(form(section));
  await userEvent.click(screen.getByRole('button', { name: /^Ficha académica/ }));
  expect(change).toHaveBeenCalledWith({ show: CARDS.ACADEMIC });
  expect(CARDS.ACADEMIC).not.toContain('PRICE');
  rerender(form({ ...section, show: CARDS.ACADEMIC }));
  expect(screen.getByRole('button', { name: /^Ficha académica/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.getByRole('checkbox', { name: 'Docente' })).toBeChecked();
  await userEvent.click(screen.getByRole('checkbox', { name: 'Docente' }));
  expect(change).toHaveBeenLastCalledWith({
    show: CARDS.ACADEMIC.filter((one) => one !== 'TEACHER'),
  });
});

it('cada fondo dice su nombre, está el acento, y otro color va aparte', async () => {
  const change = vi.fn();
  const panel = (more: Partial<Section>) => (
    <Design
      section={{ ...newSection('TEXT', 'text'), ...more }}
      onChange={change}
      onCopy={null}
      onKeep={vi.fn()}
      onClose={vi.fn()}
    />
  );
  const { rerender } = render(panel({}));
  const tones = within(screen.getByRole('group', { name: 'Fondo' }));
  for (const name of ['Automático', 'Claro', 'Gris', 'Tono suave', 'Tu color', 'Oscuro'])
    expect(tones.getByRole('button', { name })).toHaveTextContent(name);
  await userEvent.click(tones.getByRole('button', { name: 'Tu acento' }));
  expect(change).toHaveBeenLastCalledWith({ tone: 'ACCENT' });
  const own = tones.getByLabelText(/^Otro color/);
  expect(own).toHaveAttribute('type', 'color');
  fireEvent.change(own, { target: { value: '#ff7a00' } });
  expect(change).toHaveBeenLastCalledWith({ tone: 'OWN', color: '#ff7a00' });
  // El que ya se eligió vuelve sin escogerlo otra vez
  rerender(panel({ tone: 'BRAND', color: '#ff7a00' }));
  await userEvent.click(screen.getByLabelText(/^Otro color/));
  expect(change).toHaveBeenLastCalledWith({ tone: 'OWN' });
});

it('otro color se aplica solo a su sección, y siempre se lee', () => {
  const text = (id: string, more: Partial<Section>): Section => ({
    ...newSection('TEXT', id),
    title: id,
    text: 'Matrícula abierta',
    ...more,
  });
  const page = {
    sections: [
      text('uno', { tone: 'OWN', color: '#ffe000' }),
      text('dos', { tone: 'ACCENT' }),
      text('tres', { tone: 'BRAND' }),
    ],
  } as unknown as Page;
  render(
    <PublicPage
      owner={{ name: 'Centro Uno', logo: null }}
      page={page}
      stock={stock()}
      onAsk={vi.fn()}
      onEnter={vi.fn()}
      onLegal={vi.fn()}
    />,
  );
  const part = (id: string) => document.getElementById(`parte-${id}`) as HTMLElement;
  expect(part('uno').style.background).toBe('rgb(255, 224, 0)');
  expect(part('dos').getAttribute('style')).toBeNull();
  expect(part('dos').className).toContain('bg-accent text-on-accent');
  expect(part('tres').className).toContain('bg-brand text-on-brand');
  for (const color of [
    '#ffffff',
    '#000000',
    '#ffe000',
    '#777777',
    '#7a7a7a',
    '#ff0000',
    '#1b57ad',
  ]) {
    const { fill, ink } = groundOf(color);
    expect(contrast(fill, ink)).toBeGreaterThanOrEqual(4.5);
  }
});

it('un curso nuevo no sale en la página pública si no se enciende', async () => {
  render(<NewCourse id={null} />);
  const outside = await screen.findByRole('switch', { name: 'Se muestra en la página pública' });
  expect(outside).not.toBeChecked();
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Costura');
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  const made = () => calls.filter((c) => c.key === 'POST /courses').map((c) => c.body);
  await waitFor(() => expect(made()).toHaveLength(1));
  expect(made()[0]).not.toHaveProperty('is_public');
  cleanup();
  render(<NewCourse id={null} />);
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Se muestra en la página pública' }),
  );
  await userEvent.type(screen.getByLabelText('Nombre del curso'), 'Bordado');
  await userEvent.click(screen.getByRole('button', { name: 'Crear curso' }));
  await waitFor(() => expect(made()[1]).toMatchObject({ is_public: true }));
});

it('en los ajustes se enciende y, encendido, se puede destacar', async () => {
  const set = vi.fn();
  const values = (more: object) => ({ is_public: false, is_featured: false, ...more }) as never;
  const { rerender } = render(<Outside v={values({})} set={set} />);
  expect(screen.queryByRole('checkbox')).toBeNull();
  await userEvent.click(screen.getByRole('switch', { name: 'Se muestra en la página pública' }));
  expect(set).toHaveBeenLastCalledWith({ is_public: true });
  rerender(<Outside v={values({ is_public: true })} set={set} />);
  await userEvent.click(screen.getByRole('checkbox', { name: /^Destacarlo/ }));
  expect(set).toHaveBeenLastCalledWith({ is_featured: true });
});

it('la lista de cursos dice cuáles están afuera, los filtra y los cambia ahí mismo', async () => {
  render(<CourseList admin />);
  await screen.findByRole('link', { name: 'Costura' });
  // El oculto está marcado, pero hoy no lo ve nadie
  expect(screen.getAllByText('En la página pública', { selector: 'span' })).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Acciones de Bordado' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Mostrar en la página pública' }));
  await waitFor(() =>
    expect(calls.find((c) => c.key === 'PUT /courses/b')?.body).toEqual({ is_public: true }),
  );
  await userEvent.selectOptions(screen.getByLabelText('Estado'), 'WEB');
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Bordado' })).toBeNull());
  expect(screen.getByRole('link', { name: 'Costura' })).toBeVisible();
});
