import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { screensOf } from '../institution/menus';
import { PLAIN } from '../template';
import type { TrainingRecord } from './api';
import { RecordPage } from './RecordPage';

const record: TrainingRecord = {
  employer: { name: 'Kuntur S.A.C.', tax_id: '20512345678', address: null, activity: null },
  sessions: [
    {
      course_id: 'c1',
      title: 'Trabajo en altura',
      hours: null,
      trainers: ['Rosa Díaz'],
      first_on: '2027-03-01',
      last_on: '2027-03-05',
      attendees: [
        {
          last_name: 'Quispe',
          first_name: 'Ana',
          document: '45678912',
          area: 'Obra',
          date: '2027-03-01',
          time: '10:00',
          result: 'PASSED',
          grade: '18 de 20',
          valid_until: '2027-04-01',
          renewal: 'SOON',
        },
        {
          last_name: 'Ríos',
          first_name: 'Beto',
          document: null,
          area: null,
          date: '2027-03-05',
          time: '15:30',
          result: 'FAILED',
          grade: '5 de 20',
          valid_until: null,
          renewal: null,
        },
      ],
      missing: [
        {
          last_name: 'Soto',
          first_name: 'Caro',
          document: null,
          area: null,
          result: 'NOT_TAKEN',
          grade: null,
          percent: 40,
          due_on: '2027-03-31',
        },
      ],
    },
  ],
  courses: [{ id: 'c1', title: 'Trabajo en altura' }],
  areas: [{ id: 'a1', title: 'Obra' }],
};
let asked: string[] = [];
let answer: TrainingRecord;

beforeEach(() => {
  asked = [];
  answer = record;
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    return Promise.resolve(new Response(JSON.stringify({ data: answer })));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('muestra la hoja con quién no aprobó, quién renueva y qué dato falta', async () => {
  render(<RecordPage />);
  const people = within(await screen.findByRole('region', { name: /Participantes de/ }));
  expect(
    people.getByRole('row', { name: /Quispe, Ana.*45678912.*Aprobó.*Le toca renovar/ }),
  ).toBeVisible();
  expect(people.getByRole('row', { name: /Ríos, Beto.*No aprobó/ })).toBeVisible();
  expect(people.getByRole('columnheader', { name: 'Firma' })).toBeVisible();
  expect(
    screen.getByText('2 personas capacitadas · 1 no aprobó · 1 entra en renovación'),
  ).toBeVisible();
  expect(screen.getByText(/Soto, Caro · No la rindió · Va en 40 %/)).toBeVisible();
  const gaps = within(screen.getByRole('region', { name: 'Falta completar' }));
  expect(gaps.getByText(/el domicilio, la actividad económica/)).toBeVisible();
  expect(gaps.getByText(/2 personas no tienen su documento/)).toBeVisible();
  expect(gaps.getByText(/Las horas de «Trabajo en altura»/)).toBeVisible();
  expect(gaps.queryByText(/Quién capacita/)).toBeNull();
});

it('el Excel lleva lo mismo que se está viendo', async () => {
  const user = userEvent.setup();
  render(<RecordPage />);
  await screen.findByRole('region', { name: /Participantes de/ });
  await user.selectOptions(screen.getByLabelText('Área'), 'Obra');
  await user.selectOptions(screen.getByLabelText('Se marca como'), 'Inducción');
  const href = (await screen.findByRole('link', { name: 'Descargar Excel' })).getAttribute('href');
  expect(href).toMatch(/record\/file\?from=\d{4}-01-01&to=.*&area=a1&kind=INDUCTION$/);
  expect(asked.at(-1)).toContain('area=a1');
});

it('sin nadie en el periodo, lo dice y no hay nada que imprimir', async () => {
  answer = { ...record, sessions: [] };
  render(<RecordPage />);
  expect(await screen.findByText(/Nadie terminó un curso/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Imprimir' })).toBeNull();
});

it('está en el menú de una empresa solo para quien ve los informes', () => {
  const sees = (permissions: string[]) =>
    screensOf({ role: 'COORDINATOR', permissions } as Parameters<typeof screensOf>[0], {
      ...PLAIN,
      level: 'COMPANY',
      off: [],
    }).some((screen) => screen.path === '/capacitacion/registro');
  expect(sees(['reports.view'])).toBe(true);
  expect(sees(['courses.enroll'])).toBe(false);
});
