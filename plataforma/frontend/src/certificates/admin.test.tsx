import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Mails } from '../notices/Mails';
import type { Scene } from '../questions/board/draft';
import { blank, toScene } from '../questions/board/lookOnly';
import { PLAIN, TemplateContext } from '../template';
import { Admin } from './Admin';
import { CourseCertificate } from './CourseCertificate';
import { paperTemplates } from './layout';
import { Paper } from './Paper';

let routes: Record<string, (body: never) => unknown>;
let sent: { key: string; body: unknown; url: string }[];
const body = (key: string) => sent.filter((s) => s.key === key).at(-1)?.body;
const show = (page: React.ReactNode) =>
  render(
    <TemplateContext value={{ ...PLAIN, place: { name: 'Colegio Uno', logo: null } }}>
      {page}
    </TemplateContext>,
  );

beforeEach(() => {
  sent = [];
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    const data = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    sent.push({ key, body: data, url });
    const route = routes[key];
    if (!route) return Promise.reject(new Error(`Sin respuesta: ${key}`));
    const answer = route(data as never);
    return Promise.resolve(answer instanceof Response ? answer : Response.json(answer));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const usual = {
  id: 't1',
  name: 'Certificado del curso',
  title: 'Certificado',
  body: 'por completar satisfactoriamente el curso',
  color: '#0b6f5a',
  hours: null,
  signer_name: null,
  signer_role: null,
  courses: ['Fracciones'],
};
const diploma = {
  ...usual,
  id: 't2',
  name: 'Diploma',
  title: 'Diploma',
  hours: 20,
  signer_name: 'Rosa Díaz',
  signer_role: 'Directora',
  courses: [],
};
const issued = {
  id: 'k1',
  code: 'ABCD-EFGH-JKMN',
  student: 'Ana Prueba',
  title: 'Fracciones',
  grade: null,
  issued_at: '2026-12-01T15:00:00Z',
  expires_at: null,
  revoked_at: null,
  state: 'VALID',
  reason: null,
};
const pageOf = (...rows: object[]) => ({
  data: rows,
  meta: { total: rows.length, page: 1, pages: 1 },
});

it('cambia una plantilla y la ve cambiar; la principal no se quita y una sin cursos sí', async () => {
  routes = {
    'GET /certificate-templates': () => ({ data: [usual, diploma] }),
    'GET /issued-certificates': () => pageOf(),
    'PUT /certificate-templates/t2': (sentBody: object) => ({
      data: [usual, { ...diploma, ...sentBody, hours: 20 }],
      id: 't2',
    }),
    'DELETE /certificate-templates/t2': () => ({ data: [usual] }),
  };
  show(<Admin />);
  expect(await screen.findByText(/cursos que la usan: Fracciones/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Quitar' })).toBeNull();
  expect(screen.getByText(/su certificado aparecerá aquí/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Diploma' }));
  const paper = screen.getByRole('article');
  expect(paper).toHaveTextContent('Colegio Uno otorga el presente a');
  expect(paper).toHaveTextContent(/20 horas/);
  await userEvent.clear(screen.getByLabelText('Título'));
  await userEvent.type(screen.getByLabelText('Título'), 'Constancia');
  expect(paper).toHaveTextContent('Constancia');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() =>
    expect(body('PUT /certificate-templates/t2')).toMatchObject({
      name: 'Diploma',
      title: 'Constancia',
      hours: '20',
      color: '#0b6f5a',
    }),
  );
  expect(await screen.findByText('Guardada.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Quitar' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Diploma' })).toBeNull());
});

it('busca entre los emitidos y anula con un motivo', async () => {
  let gone = false;
  routes = {
    'GET /certificate-templates': () => ({ data: [usual] }),
    'GET /issued-certificates': () =>
      pageOf(gone ? { ...issued, state: 'REVOKED', reason: 'Mal escrito' } : issued),
    'POST /issued-certificates/k1/revoke': () => {
      gone = true;
      return { data: {} };
    },
  };
  show(<Admin />);
  expect(await screen.findByRole('link', { name: 'ABCD-EFGH-JKMN' })).toHaveAttribute(
    'href',
    '/certificado/ABCD-EFGH-JKMN',
  );
  await userEvent.type(screen.getByLabelText('Buscar por persona, curso o código'), 'ana');
  await waitFor(() => expect(sent.some((s) => s.url.includes('q=ana'))).toBe(true));
  await userEvent.click(await screen.findByRole('button', { name: /Anular el certificado/ }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByLabelText('Motivo'), 'Mal escrito');
  await userEvent.click(dialog.getByRole('button', { name: 'Anular' }));
  expect(await screen.findByText('Anulado')).toBeInTheDocument();
  expect(screen.getByText('Mal escrito')).toBeInTheDocument();
});

it('comprueba un código aunque se pegue sin guiones o con el enlace', async () => {
  routes = {
    'GET /certificate-templates': () => ({ data: [usual] }),
    'GET /issued-certificates': () => pageOf(),
    'GET /certificates/ABCD-EFGH-JKMN': () => ({ data: issued }),
    'GET /certificates/AAAA-AAAA-AAAA': () => Response.json({}, { status: 404 }),
  };
  show(<Admin />);
  await userEvent.click(await screen.findByRole('button', { name: 'Comprobar un código' }));
  const dialog = within(screen.getByRole('dialog'));
  const ask = async (code: string) => {
    await userEvent.clear(dialog.getByLabelText('Código'));
    await userEvent.type(dialog.getByLabelText('Código'), code);
    await userEvent.click(dialog.getByRole('button', { name: 'Comprobar' }));
  };
  await ask('https://uno.nexoskill.com/certificado/abcdefghjkmn');
  expect(await dialog.findByText(/auténtico y está vigente/)).toBeInTheDocument();
  expect(dialog.getByText(/Ana Prueba, curso «Fracciones»/)).toBeInTheDocument();
  await ask('AAAA-AAAA-AAAA');
  expect(await dialog.findByText('Ningún certificado tiene ese código.')).toBeInTheDocument();
  await ask('corto');
  expect(await dialog.findByText('Ningún certificado tiene ese código.')).toBeInTheDocument();
});

it('el curso elige qué plantilla entrega, o ninguna', async () => {
  const course = (template_id: string | null) => ({
    data: {
      title: 'Fracciones',
      templates: [usual, diploma],
      gives: [
        {
          id: 'g1',
          name: 'Certificado',
          given: 0,
          is_enabled: template_id !== null,
          template_id,
          needs_pass: false,
          pass_grade: null,
          hours: null,
          valid_months: null,
          signer_name: null,
          signer_role: null,
        },
      ],
      pass: '11 de 20',
      scale: { letters: [], max: 20, pass: '11 de 20' },
      issued: [],
      waiting: [],
    },
  });
  routes = {
    'GET /courses/c1/certificates': () => course(null),
    'PUT /courses/c1/certificates/g1': (b: { template_id: string; is_enabled: boolean }) =>
      course(b.is_enabled ? b.template_id : null),
  };
  show(<CourseCertificate courseId="c1" />);
  const select = await screen.findByLabelText('Se entrega al terminar');
  expect(select).toHaveDisplayValue('Este curso no entrega');
  expect(screen.queryByRole('article')).toBeNull();
  await userEvent.selectOptions(select, 'Plantilla: Diploma');
  // Lo que el curso deja vacío sale de la plantilla
  expect(screen.getByRole('article')).toHaveTextContent(/Fracciones.*20 horas.*Rosa Díaz/);
  // Con nota, cada certificado puede pedir la suya
  expect(screen.queryByLabelText('Desde qué nota')).toBeNull();
  await userEvent.click(screen.getByLabelText('Además, pedir una nota'));
  expect(screen.getByText('Vacío: 11 de 20, con lo que se aprueba el curso.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Desde qué nota'), '16');
  await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
  await waitFor(() =>
    expect(body('PUT /courses/c1/certificates/g1')).toMatchObject({
      is_enabled: true,
      template_id: 't2',
      hours: '',
      needs_pass: true,
      pass_grade: '16',
    }),
  );
});

const mail = {
  kind: 'GRADE',
  name: 'Nota publicada',
  when: 'Al publicar una nota',
  on: true,
  can_stop: true,
  subject: 'Ya tienes nota en {actividad}',
  body: 'Hola {nombre}, entra a {institucion}.',
  usual: {
    subject: 'Ya tienes nota en {actividad}',
    body: 'Hola {nombre}, entra a {institucion}.',
  },
  variables: ['nombre', 'actividad', 'curso', 'institucion'],
};
const welcome = { ...mail, kind: 'WELCOME', name: 'Bienvenida', can_stop: false };

it('los correos automáticos se apagan, se cambian y se ven con datos de muestra', async () => {
  routes = {
    'GET /automatic-mails': () => ({ data: [welcome, mail] }),
    'PUT /automatic-mails/GRADE/state': (b: { on: boolean }) => ({
      data: [welcome, { ...mail, on: b.on }],
    }),
    'POST /automatic-mails/GRADE/preview': () => ({
      data: {
        subject: 'Ya tienes nota en Problemas resueltos',
        html: '<img src="https://uno.nexo.pe/api/v1/institution/logo.png">Hola',
        home: 'https://uno.nexo.pe',
      },
    }),
    'POST /automatic-mails/GRADE/test': () => ({ data: { email: 'admin@uno.pe' } }),
    'PUT /automatic-mails/GRADE': () =>
      Response.json(
        { message: 'x', errors: { subject: ['No existe {apodo} en este correo.'] } },
        { status: 422 },
      ),
  };
  show(<Mails />);
  // El de bienvenida lleva el enlace: no se apaga
  expect(await screen.findByRole('button', { name: 'Editar: Bienvenida' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pausar: Bienvenida' })).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Ver: Nota publicada' }));
  let dialog = within(screen.getByRole('dialog'));
  // La arma el servidor: aquí se ve en un marco, con las imágenes de esta dirección
  expect(await dialog.findByText('Ya tienes nota en Problemas resueltos')).toBeInTheDocument();
  expect(dialog.getByTitle('Así llega')).toHaveAttribute(
    'srcdoc',
    `<img src="${location.origin}/api/v1/institution/logo.png">Hola`,
  );
  await userEvent.click(dialog.getByRole('button', { name: 'Cerrar' }));

  await userEvent.click(screen.getByRole('button', { name: 'Editar: Nota publicada' }));
  dialog = within(screen.getByRole('dialog'));
  expect(
    dialog.getByText(/Puedes usar \{nombre\}, \{actividad\}, \{curso\} y \{institucion\}\./),
  ).toBeInTheDocument();
  expect(dialog.queryByRole('button', { name: 'Volver al texto original' })).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Enviarme una prueba' }));
  expect(await dialog.findByText('Va en camino a admin@uno.pe.')).toBeVisible();
  expect(body('POST /automatic-mails/GRADE/test')).toEqual({
    subject: mail.subject,
    body: mail.body,
  });
  await userEvent.type(dialog.getByLabelText('Asunto'), ' {{apodo}');
  await userEvent.click(dialog.getByRole('button', { name: 'Guardar' }));
  expect(await dialog.findByText('No existe {apodo} en este correo.')).toBeInTheDocument();
  await userEvent.click(dialog.getByRole('button', { name: 'Volver al texto original' }));
  expect(dialog.getByLabelText('Asunto')).toHaveValue(mail.subject);
  await userEvent.click(dialog.getByRole('button', { name: 'Cancelar' }));

  await userEvent.click(screen.getByRole('button', { name: 'Pausar: Nota publicada' }));
  expect(
    await screen.findByRole('button', { name: 'Activar: Nota publicada' }),
  ).toBeInTheDocument();
  expect(body('PUT /automatic-mails/GRADE/state')).toEqual({ on: false });
  await userEvent.type(screen.getByLabelText('Buscar'), 'BIENV');
  expect(screen.queryByText('Nota publicada')).toBeNull();
});

it('en la hoja libre se mueve cada cosa y se escribe encima; y se puede volver a la de siempre', async () => {
  routes = {
    'GET /certificate-templates': () => ({ data: [usual] }),
    'GET /issued-certificates': () => pageOf(),
    'PUT /certificate-templates/t1': (sentBody: object) => ({
      data: [{ ...usual, ...sentBody, hours: null }],
      id: 't1',
    }),
  };
  show(<Admin />);
  await userEvent.click(await screen.findByRole('button', { name: 'Diseñar a mi gusto' }));
  const sheet = within(screen.getByRole('group', { name: 'Lámina' }));
  await userEvent.dblClick(sheet.getByRole('button', { name: 'Título' }));
  const words = sheet.getByRole('textbox', { name: 'Texto' });
  await userEvent.clear(words);
  await userEvent.type(words, 'Diploma de honor');
  // Es el mismo dato del formulario
  expect(screen.getByRole('textbox', { name: 'Título' })).toHaveValue('Diploma de honor');
  sheet.getByRole('button', { name: 'Logo' }).focus();
  await userEvent.keyboard('{Delete}');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(sent.some((s) => s.key.startsWith('PUT'))).toBe(true));
  const saved = body('PUT /certificate-templates/t1') as { title: string; layout: Scene };
  expect(saved.title).toBe('Diploma de honor');
  const fields = saved.layout.elements.map((e) => e.field).filter(Boolean);
  expect(fields).toEqual(expect.arrayContaining(['student', 'course', 'qr', 'code']));
  expect(fields).not.toContain('logo');
  await userEvent.click(screen.getByRole('button', { name: 'Volver al diseño de siempre' }));
  expect(screen.getByRole('article')).toHaveTextContent('Colegio Uno otorga el presente a');
});

it('cada plantilla de hoja lleva lo que no puede faltar, una sola vez', () => {
  for (const { name, make } of paperTemplates('#0b6f5a')) {
    const fields = make().elements.flatMap((e) => e.field ?? []);
    expect(new Set(fields).size, name).toBe(fields.length);
    expect(fields, name).toEqual(
      expect.arrayContaining(['title', 'student', 'body', 'course', 'signer', 'qr', 'code']),
    );
  }
});

it('la hoja libre se ve con los datos de la persona, y lo que falta no deja un hueco', () => {
  const [classic] = paperTemplates('#0b6f5a');
  const paper = {
    ...{ heading: 'Diploma', body: 'por aprobar', color: '#0b6f5a', institution: 'Uno' },
    ...{ student: 'Ana Díaz', title: 'Costura', grade: null, hours: 8, signer: null },
    ...{ issued_at: '2026-12-01T15:00:00Z', expires_at: null, code: 'ABCD-EFGH-JKMN' },
    ...{ qr: 'data:image/svg+xml;base64,AA==', layout: toScene(classic?.make() ?? blank()) },
  };
  render(<Paper paper={paper} logo={null} />);
  expect(screen.getByRole('heading', { level: 1, name: 'Ana Díaz' })).toBeInTheDocument();
  expect(screen.getByRole('article')).toHaveTextContent('Costura');
  expect(screen.getByRole('img', { name: 'Código QR' })).toBeInTheDocument();
  expect(screen.queryByText('Logo')).toBeNull();
  expect(screen.queryByText('Quién firma')).toBeNull();
});
