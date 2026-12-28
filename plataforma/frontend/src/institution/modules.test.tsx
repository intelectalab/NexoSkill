import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';

import { PLAIN, TemplateContext } from '../template';
import type { Institution } from './api';
import { IntegrationsPage } from './IntegrationsPage';
import { ModulesPage } from './ModulesPage';

let answers: Record<string, unknown>;
const sent: unknown[] = [];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  sent.length = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace(/^.*\/api\/v1/, '')}`;
    if (init.method === 'PUT') {
      const body = JSON.parse(init.body as string) as { off: string[] };
      sent.push(body);
      return Promise.resolve(Response.json({ data: { ...PLAIN, off: body.off } }));
    }
    return Promise.resolve(
      key in answers ? Response.json(answers[key]) : Response.json({}, { status: 404 }),
    );
  });
});

const place = { name: 'Colegio', level: 'SCHOOL', template: PLAIN } as unknown as Institution;

it('encender es inmediato; apagar pide confirmación', async () => {
  answers = {};
  const saved = vi.fn();
  render(<ModulesPage institution={{ ...place, beyond_plan: ['mocks'] }} onSaved={saved} />);
  expect(screen.getByRole('checkbox', { name: /Simulacros.*Tu plan no lo incluye/ })).toBeChecked();
  await userEvent.click(screen.getByRole('checkbox', { name: /^Asignaciones/ }));
  await waitFor(() => expect(sent).toEqual([expect.objectContaining({ off: ['sales'] })]));

  await userEvent.click(screen.getByRole('checkbox', { name: /^Horarios/ }));
  expect(sent).toHaveLength(1);
  await userEvent.click(screen.getByRole('button', { name: 'Apagar' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toMatchObject({ off: ['sales', 'timetable'] });
  expect(saved).toHaveBeenCalledTimes(2);
});

it('dice qué está conectado, y no ofrece lo que el servidor no tiene', async () => {
  answers = {
    'GET /moodle': { data: [{ id: 'm', name: 'Moodle', open: true }] },
    'GET /tools': { data: { ours: {}, tools: [] } },
    'GET /institution/details': { data: { google_login: false }, google_ready: false },
  };
  render(
    <TemplateContext value={{ ...PLAIN }}>
      <IntegrationsPage />
    </TemplateContext>,
  );
  expect(await screen.findByText('1 conexión')).toBeInTheDocument();
  expect(
    await screen.findByRole('link', { name: 'Conectar: Herramientas externas' }),
  ).toBeVisible();
  await waitFor(() => expect(screen.queryByText('Ingreso con Google')).toBeNull());
  // Sin venta de cursos no hay nada que cobrar en línea
  expect(screen.queryByText('Cobro en línea')).toBeNull();
});
