import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Evaluations } from '../grades/Evaluations';
import { AddDialog } from './AddDialog';
import type { Draft, DraftItem, ItemType } from './api';
import { CourseEditor } from './CourseEditor';
import { CourseView } from './Learn';
import { MaterialDialog } from './MaterialDialog';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.find((c) => c.key === key)?.body;

const item = (id: string, type: ItemType, title: string, over: object = {}): DraftItem => ({
  id,
  section_id: 's1',
  type,
  title,
  text: null,
  url: null,
  file: null,
  files: [],
  pages: [],
  questions: [],
  rule: {
    visible: true,
    required: true,
    completion: 'VIEW',
    opens_at: null,
    closes_at: null,
    after: null,
  },
  ...over,
});
const course = (over: Partial<Draft> = {}): Draft => ({
  id: 'c1',
  title: 'Ciencias',
  summary: null,
  sequential: false,
  level: null,
  version: 1,
  published_at: null,
  has_changes: false,
  sections: [
    {
      id: 's1',
      title: 'Unidad 1',
      items: [item('a', 'TEXT', 'Lectura'), item('b', 'QUIZ', 'Examen')],
    },
    { id: 's2', title: 'Unidad 2', items: [] },
  ],
  ...over,
});

beforeEach(() => {
  calls.length = 0;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '').split('?')[0] ?? ''}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
  routes = { 'GET /courses/c1': () => json({ data: course() }) };
});
afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});
const button = (name: string | RegExp) => screen.getByRole('button', { name });

it('se comparte sin activar la edición, en la última sección si no se elige otra', async () => {
  routes['POST /courses/c1/share'] = () => json({ data: course(), shown: true }, 201);
  render(<CourseEditor id="c1" />);
  const box = await screen.findByLabelText('Comparte con tus alumnos');
  expect(button('Publicar')).toBeDisabled();
  await userEvent.type(box, 'El agua https://ejemplo.test/agua');
  expect(screen.getByText('Se publicará: Enlace: El agua')).toBeVisible();
  await userEvent.click(button('Publicar'));
  expect(await screen.findByText(/Tus alumnos ya lo ven/)).toBeVisible();
  expect(box).toHaveValue('');
  expect(sent('POST /courses/c1/share')).toEqual({
    section_id: 's2',
    publish: true,
    items: [{ type: 'LINK', title: 'El agua', url: 'https://ejemplo.test/agua' }],
  });
});

it('si algo no se pudo compartir, dice qué y no borra lo escrito', async () => {
  routes['POST /courses/c1/share'] = () =>
    json({ message: 'x', errors: { items: ['«El agua»: la dirección no sirve.'] } }, 422);
  render(<CourseEditor id="c1" />);
  const box = await screen.findByLabelText('Comparte con tus alumnos');
  await userEvent.type(box, 'https://ejemplo.test/agua');
  await userEvent.click(button('Publicar'));
  expect(await screen.findByText('«El agua»: la dirección no sirve.')).toBeVisible();
  expect(box).toHaveValue('https://ejemplo.test/agua');
});

it('un archivo que falla se nombra y no deja publicar hasta quitarlo', async () => {
  routes['POST /files'] = () =>
    json({ message: 'x', errors: { file: ['Pesa más de 20 MB.'] } }, 422);
  render(<CourseEditor id="c1" />);
  await userEvent.type(await screen.findByLabelText('Comparte con tus alumnos'), 'Hola');
  await userEvent.upload(
    screen.getByLabelText('Adjuntar archivos', { selector: 'input' }),
    [
      new File(['x'], 'guia.pdf', { type: 'application/pdf' }),
      new File(['x'], 'clase.mp4', { type: 'video/mp4' }),
    ],
    { applyAccept: false },
  );
  expect(await screen.findByText(/Pesa más de 20 MB/)).toBeVisible();
  expect(screen.getByText(/pegando su enlace de YouTube/)).toBeVisible();
  expect(button('Publicar')).toBeDisabled();
  await userEvent.click(button('Quitar: guia.pdf'));
  await userEvent.click(button('Quitar: clase.mp4'));
  expect(button('Publicar')).toBeEnabled();
});

it('cada pestaña tiene su dirección, y «Atrás» vuelve a la anterior', async () => {
  vi.stubGlobal('scrollTo', () => undefined);
  history.replaceState(null, '', '/cursos/c1/evaluaciones');
  render(<CourseEditor id="c1" />);
  await screen.findByRole('tab', { name: 'Ajustes' });
  // «Evaluaciones» ya no es pestaña: es la vista «Por calificar» dentro de «Calificaciones»
  expect(screen.queryByRole('tab', { name: 'Evaluaciones' })).toBeNull();
  expect(screen.getByRole('tab', { name: /^Por calificar/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Ajustes' }));
  expect(location.pathname).toBe('/cursos/c1/ajustes');
  history.back();
  await waitFor(() => expect(location.pathname).toBe('/cursos/c1/evaluaciones'));
  await userEvent.click(screen.getByRole('tab', { name: 'Contenido' }));
  expect(location.pathname).toBe('/cursos/c1');
  // Las dos caras de las notas conviven en una pestaña, cada una con su dirección
  await userEvent.click(screen.getByRole('tab', { name: 'Calificaciones' }));
  expect(location.pathname).toBe('/cursos/c1/calificaciones');
  await userEvent.click(screen.getByRole('tab', { name: /^Por calificar/ }));
  expect(location.pathname).toBe('/cursos/c1/evaluaciones');
  await userEvent.click(screen.getByRole('tab', { name: 'Contenido' }));
  // Lo que se abre cada tanto está en «Más», y abierto se ve arriba
  expect(screen.queryByRole('tab', { name: 'Banco' })).toBeNull();
  await userEvent.click(button('Más'));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Banco' }));
  expect(location.pathname).toBe('/cursos/c1/banco');
  expect(screen.getByRole('tab', { name: 'Banco' })).toHaveAttribute('aria-selected', 'true');
});

it('el docente lee el texto donde lo leerá su alumno', async () => {
  const text = item('t', 'LABEL', 'Aviso', { text: 'Empieza por **aquí**.' });
  routes['GET /courses/c1'] = () =>
    json({ data: course({ sections: [{ id: 's1', title: 'Unidad 1', items: [text] }] }) });
  render(<CourseEditor id="c1" />);
  expect(await screen.findByText('aquí')).toBeVisible();
  expect(screen.queryByText('Aviso')).toBeNull();
});

it('en modo edición la sección se renombra, se oculta y sus elementos se arrastran', async () => {
  routes['PUT /sections/s1'] = () => json({ data: course() });
  routes['PUT /sections/s1/visibility'] = () => json({ data: course() });
  routes['POST /items/a/move'] = () => json({ data: course() });
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('switch', { name: 'Modo edición' }));
  const name = screen.getByLabelText('Nombre del módulo: Unidad 1');
  await userEvent.clear(name);
  await userEvent.type(name, 'El agua{Enter}');
  await waitFor(() => expect(sent('PUT /sections/s1')).toEqual({ title: 'El agua' }));
  await userEvent.click(button('Ocultar: Unidad 1'));
  expect(sent('PUT /sections/s1/visibility')).toEqual({ hidden: true });

  const kept: Record<string, string> = {};
  const dataTransfer = {
    types: ['application/x-nexoskill-item'],
    files: [],
    setData: (type: string, value: string) => (kept[type] = value),
    getData: (type: string) => kept[type] ?? '',
  };
  const row = (title: string) => {
    const li = button(`Editar: ${title}`).closest('li');
    if (!li) throw new Error(title);
    return li;
  };
  fireEvent.dragStart(row('Lectura'), { dataTransfer });
  fireEvent.drop(screen.getAllByText('o arrastra archivos hasta aquí')[1] ?? document, {
    dataTransfer,
  });
  await waitFor(() =>
    expect(sent('POST /items/a/move')).toEqual({ section_id: 's2', position: 0 }),
  );
});

it('la ventana de añadir tiene sus tres grupos, busca sin tildes y muestra lo que más usa', async () => {
  const onPick = vi.fn();
  render(
    <AddDialog
      section="Unidad 1"
      level="SCHOOL"
      frequent={['TEXT', 'QUIZ', 'CERTIFICATE']}
      taken={['CERTIFICATE']}
      onPick={onPick}
      onClose={() => undefined}
    />,
  );
  const names = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
  expect(names()).toEqual([
    'Lo que más usas',
    'Recursos Para compartir material',
    'Actividades para participar El alumno opina, pregunta o comparte',
    'Actividades para practicar y evaluar Con o sin nota',
  ]);
  expect(screen.queryByRole('button', { name: /Certificado/ })).toBeNull();
  expect(button(/de \d+ tipos\. No pone nota/)).toBeVisible();
  await userEvent.type(screen.getByLabelText('Buscar'), 'practica');
  expect(names()).toEqual(['Actividades para practicar y evaluar Con o sin nota']);
  await userEvent.click(button(/^Práctica por niveles/));
  expect(onPick).toHaveBeenCalledWith('PRACTICE');
});

it('en kinder solo se ofrece lo que un niño puede usar', () => {
  render(<AddDialog section="Hoy" level="KINDER" taken={[]} onPick={vi.fn()} onClose={vi.fn()} />);
  for (const name of [/^Texto/, /^Audio/, /^Libro/, /^Actividad/])
    expect(button(name)).toBeVisible();
  for (const name of [/^Foro/, /^Enlace/, /^Cuestionario/, /^Certificado/, /^Práctica/])
    expect(screen.queryByRole('button', { name })).toBeNull();
});

it('«Crear con IA» no sale si la institución no lo tiene', async () => {
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('switch', { name: 'Modo edición' }));
  expect(screen.queryByText(/IA/)).toBeNull();
});

it('el material con IA se pide con un tema, se revisa y recién ahí se agrega', async () => {
  const write = vi.fn(() => Promise.resolve({ title: 'El agua', text: 'Sube y baja.' }));
  const onAdd = vi.fn(() => Promise.resolve());
  const props = { onQuestions: vi.fn(), onAdd, onClose: vi.fn(), write };
  const cost = { SHORT: 4, MEDIUM: 8, LONG: 12 };
  render(<MaterialDialog level="COMPANY" credits={{ cost, left: 10 }} {...props} />);
  expect(screen.queryByRole('button', { name: /^Cuento/ })).toBeNull();
  expect(screen.getByText('Cuesta 4 créditos. Después quedarán 6.')).toBeVisible();
  await userEvent.click(button('Crear borrador'));
  expect(screen.getByText('Escribe el tema.')).toBeVisible();

  await userEvent.type(screen.getByLabelText('Tema'), 'El agua');
  await userEvent.selectOptions(screen.getByLabelText('Extensión'), 'Larga');
  expect(button('Crear borrador')).toBeDisabled();
  await userEvent.selectOptions(screen.getByLabelText('Extensión'), 'Media');
  await userEvent.click(button('Crear borrador'));
  expect(write).toHaveBeenCalledWith(expect.objectContaining({ kind: 'CASE', topic: 'El agua' }));
  await userEvent.type(await screen.findByLabelText('Título'), ' dulce');
  await userEvent.click(button('Ya lo revisé, agregar al curso'));
  expect(onAdd).toHaveBeenCalledWith({ title: 'El agua dulce', text: 'Sube y baja.' }, 'CASE');
});

it('las evaluaciones dicen cuándo cierran, qué falta calificar y cuánto pesan', async () => {
  const cell = (state: string) => ({
    shown: null,
    input: '',
    passes: false,
    state,
    changed: false,
  });
  const student = (id: string, state: string) => ({
    id,
    final: null,
    notes: {},
    cells: { b: cell(state) },
  });
  routes['GET /courses/c1/weights'] = () =>
    json({
      data: { mode: 'SINGLE', groups: [], items: [{ id: 'b', weight: 5, substitute: false }] },
    });
  routes['GET /courses/c1/grades'] = () =>
    json({
      data: {
        published: true,
        items: [{ id: 'b' }],
        students: [student('x', 'REVIEW'), student('y', 'DONE'), student('z', 'NONE')],
      },
    });
  const onCreate = vi.fn();
  const { rerender } = render(
    <Evaluations course={course()} onChange={vi.fn()} onCreate={onCreate} onEdit={vi.fn()} />,
  );
  const row = within(screen.getByRole('row', { name: /Examen/ }));
  expect(row.getByText('Sin fecha')).toBeVisible();
  expect(await row.findByText('1 por calificar')).toBeVisible();
  expect(row.getByRole('cell', { name: /^2/ })).toBeVisible();
  await userEvent.click(button('Crear tarea'));
  expect(onCreate).toHaveBeenCalledWith('TASK');

  rerender(
    <Evaluations
      course={course({ sections: [] })}
      onChange={vi.fn()}
      onCreate={null}
      onEdit={vi.fn()}
    />,
  );
  expect(screen.getByText('Este curso todavía no evalúa')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Crear tarea' })).toBeNull();
});

it('el alumno ve lo nuevo, sus notas y qué le falta para el certificado', async () => {
  const step = (id: string, type: ItemType, over: object) => ({
    id,
    type,
    title: `Paso ${id}`,
    required: type !== 'CERTIFICATE',
    completion: 'VIEW',
    done: false,
    lock: null,
    text: null,
    ...over,
  });
  routes = {
    'GET /learn/courses/c1': () =>
      json({
        data: {
          ...course(),
          progress: 50,
          teachers: ['Rosa Quiroz'],
          sections: [
            {
              id: 's1',
              title: 'Unidad 1',
              items: [
                step('1', 'TEXT', { done: true }),
                step('2', 'CERTIFICATE', {}),
                step('3', 'PRACTICE', { new: true }),
              ],
            },
          ],
        },
      }),
    'GET /learn/certificates': () =>
      json({
        data: {
          issued: [],
          pending: [
            { course_id: 'c1', title: 'Ciencias', missing: [{ kind: 'ITEMS', done: 1, total: 2 }] },
          ],
        },
      }),
  };
  render(<CourseView id="c1" />);
  expect(await screen.findByText('Rosa Quiroz')).toBeVisible();
  expect(screen.getByText('1 de 3')).toBeVisible();
  expect(screen.getAllByText('Nuevo')).toHaveLength(1);
  // Sigue con lo que puede hacer, no con el certificado
  expect(button('Continuar con «Paso 3»')).toBeVisible();
  expect(screen.getByText('Certificado · opcional')).toBeVisible();
  await userEvent.click(screen.getByRole('tab', { name: 'Certificado' }));
  expect(await screen.findByText(/1 de 2/)).toBeVisible();
});

it('cada tipo dice cuándo usarlo, y Escape cierra esa ayuda sin cerrar la ventana', async () => {
  const onClose = vi.fn();
  render(<AddDialog section="Hoy" level="SCHOOL" taken={[]} onPick={vi.fn()} onClose={onClose} />);
  const help = button('Cuándo usar Libro');
  await userEvent.click(help);
  expect(screen.getByRole('note')).toHaveTextContent(/A diferencia de «Página»/);
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('note')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
});

it('un juego se elige en la misma ventana; en kinder, solo los que no piden leer', () => {
  const onGame = vi.fn();
  const { unmount } = render(
    <AddDialog
      section="Hoy"
      level="SCHOOL"
      taken={[]}
      onPick={vi.fn()}
      onGame={onGame}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(button(/^Crucigrama/));
  expect(onGame).toHaveBeenCalledWith('crossword');
  unmount();
  render(
    <AddDialog
      section="Hoy"
      level="KINDER"
      taken={[]}
      onPick={vi.fn()}
      onGame={onGame}
      onClose={vi.fn()}
    />,
  );
  expect(screen.queryByRole('button', { name: /^Crucigrama/ })).toBeNull();
  expect(button(/^Memoria/)).toBeVisible();
});

it('los simulacros siguen teniendo entrada: dentro de Calificaciones, o en su pestaña si no hay notas', async () => {
  vi.stubGlobal('scrollTo', () => undefined);
  routes['GET /courses/c1/mocks'] = () => json({ data: [] });
  history.replaceState(null, '', '/cursos/c1/evaluaciones/simulacros');
  const { unmount } = render(<CourseEditor id="c1" />);
  expect(await screen.findByRole('tab', { name: /^Calificaciones/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  unmount();
  routes['GET /courses/c1'] = () => json({ data: course({ mode: 'MOCKS' }) });
  render(<CourseEditor id="c1" />);
  expect(await screen.findByRole('tab', { name: 'Evaluaciones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.queryByRole('tab', { name: 'Libro de notas' })).toBeNull();
});

it('de «Comparte con tus alumnos» se pasa a escribir un anuncio del curso, ya elegido', async () => {
  routes['GET /announcements'] = () => json({ data: [] });
  history.replaceState(null, '', '/cursos/c1');
  render(<CourseEditor id="c1" />);
  await userEvent.click(await screen.findByRole('link', { name: /¿Es un comunicado\?/ }));
  expect(location.pathname).toBe('/cursos/c1/anuncios');
  expect(screen.getByRole('tab', { name: 'Anuncios' })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByLabelText('Título')).toBeInTheDocument();
  expect(screen.queryByLabelText('Para quién')).toBeNull();
});
