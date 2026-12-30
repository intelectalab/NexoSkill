import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { files } from '../files';
import { Finder } from '../institution/Finder';
import type { Me } from '../institution/api';
import { Timeline } from '../participation/Timeline';
import { Courses } from '../web/Courses';
import type { Draft, DraftItem, ItemInput, OpenItem } from './api';
import { Categories } from './Categories';
import { Content } from './Content';
import { ItemForm } from './ItemForm';
import { MaterialDialog } from './MaterialDialog';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let routes: Record<string, (body: never) => Response>;
const calls: { key: string; body: unknown }[] = [];
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  calls.length = 0;
  routes = {};
  localStorage.clear();
  sessionStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const route = routes[key];
    return route
      ? Promise.resolve(route((calls.at(-1)?.body ?? null) as never))
      : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

const course = {
  id: 'c1',
  title: 'Seguridad',
  version: 1,
  sections: [{ id: 's1', title: 'Uno', items: [] }],
} as unknown as Draft;
const preview = { title: 'Ley de seguridad', image: null };

it('al escribir un enlace se ve cómo se presenta su sitio, y se guarda con él', async () => {
  routes = {
    'POST /courses/c1/link-preview': () => json({ data: preview }),
    'POST /courses/c1/items': () => json({ data: course }, 201),
  };
  render(
    <ItemForm
      course={course}
      sectionId="s1"
      type="LINK"
      item={null as DraftItem | null}
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await userEvent.type(screen.getByLabelText('Dirección'), 'https://www.gob.pe/ley');
  await userEvent.tab();
  expect(await screen.findByText('Ley de seguridad')).toBeInTheDocument();
  expect(screen.getByText('gob.pe')).toBeInTheDocument();
  expect(screen.getByLabelText('Título')).toHaveValue('Ley de seguridad');
  await userEvent.click(button('Guardar en el curso'));
  await waitFor(() => expect(calls.at(-1)?.key).toBe('POST /courses/c1/items'));
  expect(calls.at(-1)?.body as ItemInput).toMatchObject({ url: 'https://www.gob.pe/ley', preview });
  // Otra dirección no se queda con la tarjeta de la anterior
  await userEvent.type(screen.getByLabelText('Dirección'), 'x');
  expect(screen.queryByText('gob.pe')).toBeNull();
});

const item = (type: OpenItem['type'], content: OpenItem['content'], level: OpenItem['level']) => (
  <Content
    page={0}
    setPage={() => undefined}
    item={{ id: 'i1', level, type, title: 'X', completion: 'VIEW', done: false, content }}
  />
);

it('un Word se lee en la página y avisa que sus imágenes están en el archivo', async () => {
  routes['GET /files/f1/text?signature=1'] = () =>
    json({ data: { chapters: [{ title: 'Capítulo 1', body: 'Usa **casco**.' }], images: 2 } });
  const file = { id: 'f1', name: 'Reglas.docx', size: 10, mime: 'x', url: '#' };
  render(item('DOCUMENT', { file: { ...file, read: '/api/v1/files/f1/text?signature=1' } }, null));
  await userEvent.click(button('Ver Reglas.docx'));
  expect(await screen.findByText('Capítulo 1')).toBeInTheDocument();
  expect(screen.getByText('casco')).toBeInTheDocument();
  expect(screen.getByText(/Sus 2 imágenes no se ven aquí/)).toBeInTheDocument();
});

it('un PDF o una imagen se muestra en la página, en una ventana o aparte, como lo eligió el docente', async () => {
  vi.stubGlobal('navigator', { ...navigator, pdfViewerEnabled: true });
  const pdf = {
    id: 'f1',
    name: 'Guía.pdf',
    size: 10,
    mime: 'application/pdf',
    url: '#',
    view: '/v',
  };
  const photo = { ...pdf, name: 'Plano.png', mime: 'image/png' };
  // Sin decir nada, como siempre: a la vista
  const { unmount } = render(item('DOCUMENT', { file: pdf }, null));
  expect(screen.getByTitle('Guía.pdf')).toBeInTheDocument();
  unmount();
  const window = render(item('DOCUMENT', { file: photo, show: 'WINDOW' }, null));
  expect(screen.queryByRole('img')).toBeNull();
  await userEvent.click(button('Ver aquí'));
  expect(screen.getByRole('img', { name: 'X' })).toHaveAttribute('src', '/v');
  window.unmount();
  render(item('DOCUMENT', { file: pdf, show: 'TAB' }, null));
  expect(screen.getByRole('link', { name: 'Abrir aparte' })).toHaveAttribute('target', '_blank');
  expect(screen.queryByTitle('Guía.pdf')).toBeNull();
});

it('un texto en su propia pestaña se ve entero, y en el jardín siempre está a la vista', () => {
  const first = render(item('TEXT', { text: 'Lee esto', show: 'TAB' }, 'SCHOOL'));
  expect(screen.queryByText('Lee esto')).toBeNull();
  first.unmount();
  history.replaceState(null, '', '/cursos/c1/i1?aparte');
  const alone = render(item('TEXT', { text: 'Lee esto', show: 'TAB' }, 'SCHOOL'));
  expect(screen.getByText('Lee esto')).toBeInTheDocument();
  alone.unmount();
  history.replaceState(null, '', '/');
  render(item('TEXT', { text: 'Lee esto', show: 'WINDOW' }, 'KINDER'));
  expect(screen.getByText('Lee esto')).toBeInTheDocument();
});

it('en el jardín un texto se escucha; en los demás no hace falta', () => {
  const cancel = vi.fn();
  vi.stubGlobal('speechSynthesis', { cancel, speak: vi.fn() });
  const { unmount } = render(item('TEXT', { text: 'Había una semilla.' }, 'KINDER'));
  expect(button('Escuchar')).toBeInTheDocument();
  unmount();
  render(item('TEXT', { text: 'Había una semilla.' }, 'SCHOOL'));
  expect(screen.queryByRole('button', { name: 'Escuchar' })).toBeNull();
});

it('el material del jardín lleva su dibujo, que se cambia o se quita', async () => {
  const onAdd = vi.fn(() => Promise.resolve());
  const view = (level: 'KINDER' | 'SCHOOL') => (
    <MaterialDialog
      level={level}
      initial={{ kind: 'STORY', title: 'La semilla', text: 'Dormía.', drawing: 'flower' }}
      write={() => Promise.reject(new Error())}
      credits={{ cost: { SHORT: 1, MEDIUM: 2, LONG: 3 }, left: 9 }}
      onQuestions={() => undefined}
      onAdd={onAdd}
      onClose={() => undefined}
    />
  );
  const { unmount } = render(view('KINDER'));
  await userEvent.click(button('Ya lo revisé, agregar al curso'));
  expect(onAdd).toHaveBeenLastCalledWith(
    { title: 'La semilla', text: '![Flor](dibujo:flower mediana centro)\n\nDormía.' },
    'STORY',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Flor', hidden: true }));
  await userEvent.click(button('Ya lo revisé, agregar al curso'));
  expect(onAdd).toHaveBeenLastCalledWith({ title: 'La semilla', text: 'Dormía.' }, 'STORY');
  unmount();
  render(view('SCHOOL'));
  expect(screen.queryByText('Dibujo')).toBeNull();
});

it('un archivo demasiado grande se dice antes de subirlo', async () => {
  const big = new File(['x'], 'clase.pdf');
  Object.defineProperty(big, 'size', { value: 40 * 1024 * 1024 });
  await expect(files.upload(big, 'document')).rejects.toMatchObject({
    message: 'Pesa 40 MB y se aceptan hasta 25 MB.',
  });
  expect(calls).toEqual([]);
});

it('las categorías se agregan, se ordenan y se eliminan con aviso', async () => {
  const one = { id: 'k1', name: 'Moda', drawing: null, courses: 2 };
  const two = { id: 'k2', name: 'Arte', drawing: 'flower', courses: 0 };
  routes = {
    'GET /course-categories': () => json({ data: [one, two] }),
    'PUT /course-categories/order': () => json({ data: [two, one] }),
    'POST /course-categories': () =>
      json({ errors: { name: ['Ya tienes una categoría con ese nombre.'] } }, 422),
    'DELETE /course-categories/k1': () => json({ data: [two] }),
  };
  render(<Categories onClose={() => undefined} />);
  await screen.findByText('Moda');
  await userEvent.click(button('Subir: Arte'));
  await waitFor(() => expect(calls.at(-1)?.body).toEqual({ ids: ['k2', 'k1'] }));
  await userEvent.type(screen.getByLabelText('Nueva categoría'), 'moda{Enter}');
  expect(await screen.findByText('Ya tienes una categoría con ese nombre.')).toBeInTheDocument();
  await userEvent.click(button('Eliminar: Moda'));
  expect(screen.getByText(/Sus 2 cursos quedan sin categoría/)).toBeInTheDocument();
  await userEvent.click(button('Eliminar categoría'));
  await waitFor(() => expect(screen.queryByText('Moda')).toBeNull());
});

it('en la línea de tiempo una marca se mueve con las flechas y se abre al tocarla', () => {
  const onOpen = vi.fn();
  const onSeek = vi.fn();
  function Bar() {
    const [at, setAt] = useState(30);
    return (
      <Timeline
        duration={120}
        second={5}
        marks={[
          { at, kind: 'QUESTION' },
          { at: null, kind: 'NOTE' },
        ]}
        onSeek={onSeek}
        onMove={(_, to) => setAt(to)}
        onOpen={onOpen}
      />
    );
  }
  render(<Bar />);
  fireEvent.keyDown(button(/en 0:30$/), { key: 'ArrowRight' });
  fireEvent.keyDown(button(/en 0:31$/), { key: 'ArrowLeft', shiftKey: true });
  fireEvent.keyDown(button(/en 0:21$/), { key: 'Enter' });
  expect(onOpen).toHaveBeenCalledWith(0);
  fireEvent.change(screen.getByLabelText('Avance del video'), { target: { value: '60' } });
  expect(onSeek).toHaveBeenCalledWith(60);
});

it('el buscador del alumno encuentra sus cursos y con quién estudia', async () => {
  routes = {
    'GET /learn/courses': () => json({ data: [{ id: 'c1', title: 'Álgebra' }] }),
    'GET /learn/people?q=alg': () =>
      json({ data: [{ name: 'Rosa Algarra', teacher: true, course: 'Arte', course_id: 'c2' }] }),
  };
  const me = { role: 'STUDENT', permissions: [] } as unknown as Me;
  const onClose = vi.fn();
  render(<Finder me={me} template={undefined} onClose={onClose} />);
  await userEvent.type(screen.getByRole('combobox'), 'alg');
  expect(await screen.findByText('Álgebra')).toBeInTheDocument();
  expect(screen.getByText('Docente · Arte')).toBeInTheDocument();
  await userEvent.click(screen.getByText('Rosa Algarra'));
  expect(location.pathname).toBe('/cursos/c2/companeros');
});

it('cada curso de la página pública se comparte con su propio enlace', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const web = { id: 'w1', title: 'Costura', price: '10.00', parts: 1, sections: [], free: 0 };
  const stock = { courses: [web], bundles: [], plans: [] } as unknown as Parameters<
    typeof Courses
  >[0]['stock'];
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(writeText);
  render(<Courses stock={stock} all onAsk={() => undefined} />);
  await user.click(button('Compartir Costura'));
  expect(writeText).toHaveBeenCalledWith(`${location.origin}?curso=w1`);
  expect(screen.getByRole('status')).toHaveTextContent('Enlace copiado');
});
