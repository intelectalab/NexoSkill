import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { kinds } from '../../questions/kinds';
import samples from '../../questions/samples.json';
import { TextEditor } from '../TextEditor';
import { clean, rtfImages } from './paste';
import { TextCourse } from './place';
import { type TextTools, TextToolsContext } from './upload';
import { TextWriterContext } from './writer';

vi.unmock('./Editor');
// jsdom no mide el texto: el editor pregunta dónde está el cursor
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
document.elementFromPoint = () => null;
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

// Cargarlo tarda si el equipo está ocupado: que no cuente en la primera prueba
beforeAll(async () => {
  await import('./Editor');
}, 60_000);

const id = '01234567-89ab-7def-8123-456789abcdef';
const said = vi.fn<(text: string) => void>();
afterEach(() => {
  cleanup();
  said.mockClear();
});
const tools: TextTools = {
  upload: (file) => Promise.resolve({ id, name: file.name, status: 'CLEAN' }),
  library: null,
  bring: (url) =>
    url.includes('roto')
      ? Promise.reject(new Error('x'))
      : Promise.resolve({ id, name: 'x', status: 'CLEAN' }),
  copy: () => Promise.resolve({ id, name: 'x', status: 'CLEAN' }),
};

function Box({ start, size = 'full' }: { start: string; size?: 'short' | 'full' | 'question' }) {
  const [text, setText] = useState(start);
  return (
    <TextToolsContext value={tools}>
      <TextCourse value={[{ id, title: 'Tarea 1' }]}>
        <TextEditor
          label="Contenido"
          size={size}
          value={text}
          variables={size === 'question' ? ['P'] : []}
          onFigure={size === 'question' ? (put) => put('[[figura 1]]') : undefined}
          onChange={(next) => {
            said(next);
            setText(next);
          }}
        />
        <button onClick={() => setText('')}>Vaciar</button>
      </TextCourse>
    </TextToolsContext>
  );
}
async function open(start: string, size?: 'short' | 'full' | 'question') {
  render(<Box start={start} {...(size ? { size } : {})} />);
  return screen.findByRole('textbox', { name: 'Contenido' }, { timeout: 5_000 });
}
const last = () => said.mock.calls.at(-1)?.[0];
function paste(where: HTMLElement, data: Record<string, string>, files: File[] = []) {
  fireEvent.paste(where, {
    clipboardData: { getData: (type: string) => data[type] ?? '', files, types: Object.keys(data) },
  });
}

test('abrir un texto no lo cambia, tampoco si estaba escrito de otra manera', async () => {
  await open('# Hola\n\n\n\n* uno\n* dos\n\n`x^2`\n\n| a | b |\n| c | d |\n\n```\ncódigo\n```');
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(said).not.toHaveBeenCalled();
});

test('cambiar un bloque deja los demás letra por letra', async () => {
  const box = await open('*  uno\n*  dos\n\nPárrafo');
  paste(box, { 'text/html': '<p>Nuevo</p>' });
  await waitFor(() => expect(last()).toMatch(/\n\nPárrafo$/));
  await userEvent.click(screen.getByRole('button', { name: 'Tabla' }));
  await waitFor(() => expect(last()).toContain('|---|---|'));
});

test('la barra corta no trae lo del editor completo', async () => {
  await open('Hola', 'short');
  for (const name of [
    'Negrita',
    'Cursiva',
    'Subrayado',
    'Enlace',
    'Imagen',
    'Archivo',
    'Video',
    'Fórmula',
  ])
    expect(screen.getByRole('button', { name })).toBeVisible();
  for (const name of ['Tabla', 'Audio', 'Columnas', 'Aviso', 'Código'])
    expect(screen.queryByRole('button', { name })).toBeNull();
});

test('cada bloque trae su barra: se cambia, y al quitarlo queda lo escrito', async () => {
  await open('Antes');
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Aviso' }), 'Correcto');
  // Se sigue escribiendo adentro: su barra aparece sola
  const callout = await screen.findByRole('toolbar', { name: 'Cambiar el aviso' });
  expect(within(callout).getByLabelText('Clase de aviso')).toHaveValue('ok');
  paste(screen.getByRole('textbox', { name: 'Contenido' }), { 'text/html': '<p>Bien</p>' });
  await waitFor(() => expect(last()).toContain('::: aviso correcto\nBien\n:::'));
  await userEvent.selectOptions(within(callout).getByLabelText('Clase de aviso'), 'Advertencia');
  await waitFor(() => expect(last()).toContain('::: aviso\nBien\n:::'));
  await userEvent.click(within(callout).getByRole('button', { name: 'Quitar el aviso' }));
  await waitFor(() => expect(last()).toMatch(/Bien/));
  expect(last()).not.toContain(':::');
});

test('las columnas se agregan y se quitan sin perder lo de dentro', async () => {
  const box = await open('::: columnas\nUno\n+++\nDos\n:::');
  await userEvent.click(within(box).getByText('Uno'));
  // jsdom no sabe dónde se tocó: el cursor va a mano
  const range = document.createRange();
  range.selectNodeContents(within(box).getByText('Uno'));
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
  fireEvent(document, new Event('selectionchange'));
  const bar = await screen.findByRole('toolbar', { name: 'Cambiar las columnas' });
  await userEvent.click(within(bar).getByRole('button', { name: '+ Columna' }));
  expect(within(bar).getByRole('button', { name: '+ Columna' })).toBeDisabled();
  await userEvent.click(within(bar).getByRole('button', { name: 'Quitar esta columna' }));
  await waitFor(() => expect(last()).toMatch(/Uno[\s\S]*Dos/));
  await userEvent.click(within(bar).getByRole('button', { name: 'Quitar las columnas' }));
  await waitFor(() => expect(last()).toBe('Uno\n\nDos'));
});

test('la vista con marcas guarda lo que se puede leer y conserva lo anterior si no', async () => {
  await open('Hola');
  await userEvent.click(screen.getByRole('button', { name: 'Ver con marcas' }));
  const source = screen.getByRole('textbox', { name: 'Texto con marcas' });
  expect(source).toHaveValue('Hola');
  fireEvent.change(source, { target: { value: '# Hola\n\n::: aviso\nx' } });
  expect(screen.getByRole('alert')).toHaveTextContent('Línea 3');
  expect(said).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Volver al editor' })).toBeDisabled();
  fireEvent.change(source, { target: { value: '# Hola\n\n::: aviso\nx\n:::' } });
  expect(last()).toBe('# Hola\n\n::: aviso\nx\n:::');
  await userEvent.click(screen.getByRole('button', { name: 'Volver al editor' }));
  expect(await screen.findByRole('heading', { name: 'Hola' })).toBeVisible();
});

test('incrustar reconoce el sitio, y uno que no está permitido lo dice', async () => {
  await open('');
  await userEvent.click(screen.getByRole('button', { name: 'Incrustar' }));
  const field = screen.getByLabelText('Enlace o código para insertar');
  await userEvent.type(field, 'https://otro.pe/algo');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(screen.getByText(/^otro\.pe no está entre los sitios permitidos/)).toBeVisible();
  await userEvent.clear(field);
  await userEvent.type(field, 'https://padlet.com/ana');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(screen.getByText(/^Ese enlace de Padlet no se puede mostrar/)).toBeVisible();
  await userEvent.clear(field);
  await userEvent.type(field, 'https://padlet.com/ana/muro-abc123def456');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(last()).toBe('[[sitio:https://padlet.com/embed/abc123def456]]'));
});

test('una imagen pide decir qué se ve al salir del campo, salvo que sea decorativa', async () => {
  await open('');
  const box = screen.getByRole('textbox', { name: 'Contenido' });
  paste(box, {}, [new File(['x'], 'flor.png', { type: 'image/png' })]);
  const alt = await screen.findByLabelText('Qué se ve en la imagen');
  expect(alt).toBeRequired();
  await userEvent.click(alt);
  await userEvent.tab();
  expect(screen.getByText('Escribe qué se ve en la imagen.')).toBeVisible();
  await userEvent.click(screen.getByLabelText('Es decorativa, no hace falta describirla'));
  expect(alt).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Insertar' }));
  await waitFor(() => expect(last()).toContain(`![](imagen:${id} mediana centro)`));
});

test('las imágenes de Google Docs se traen, y las de otro sitio se avisan', async () => {
  render(<Box start="" />);
  const box = await screen.findByRole('textbox', { name: 'Contenido' });
  paste(box, {
    'text/html':
      '<b style="font-weight:normal"><p>Antes</p><p><img src="https://lh7-rt.googleusercontent.com/docsz/a" alt="Un mapa"></p><p><img src="https://otro.test/a.png"></p></b>',
  });
  await waitFor(() => expect(said).toHaveBeenCalled());
  expect(said.mock.lastCall?.[0]).toContain(`![Un mapa](imagen:${id} mediana centro)`);
  expect(screen.getByRole('alert')).toHaveTextContent('Una imagen de lo que pegaste');
});

test('escribir con IA pone el texto en el lugar, sin guardar el formulario donde está', async () => {
  const save = vi.fn();
  render(
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <TextWriterContext
        value={({ onDone }) => (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onDone('## La idea\n\nEl agua sube.');
            }}
          >
            <button type="submit">Listo</button>
          </form>
        )}
      >
        <Box start="" />
      </TextWriterContext>
    </form>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Escribir con IA' }));
  fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
  await waitFor(() => expect(said.mock.lastCall?.[0]).toContain('## La idea\n\nEl agua sube.'));
  expect(save).not.toHaveBeenCalled();
});

test('fuera de un curso no ofrece la IA, y grabar abre su ventana', async () => {
  render(<Box start="" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Grabar' }));
  expect(screen.getByRole('dialog', { name: 'Grabar un audio' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Escribir con IA' })).toBeNull();
});

test('pegar desde Word conserva títulos, listas, tablas y negrita, y quita el resto', async () => {
  const box = await open('');
  paste(box, {
    'text/html': `<html><head><style>p{color:red}</style></head><body><!--StartFragment-->
      <p class=MsoHeading1 style="color:red">Seguridad</p>
      <p class=MsoNormal>Usa <b>casco</b> <span style="text-decoration:underline">siempre</span><o:p></o:p></p>
      <p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><![if !supportLists]><span style="mso-list:Ignore">·  </span><![endif]>Uno</p>
      <p class=MsoListParagraph style="mso-list:l0 level2 lfo1"><![if !supportLists]><span style="mso-list:Ignore">o  </span><![endif]>Dentro</p>
      <p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><![if !supportLists]><span style="mso-list:Ignore">·  </span><![endif]>Dos</p>
      <table border=1><tr><td><p>Área</p></td><td><p>Riesgo</p></td></tr><tr><td>Taller</td><td>Alto</td></tr></table>
      <script>alert(1)</script><img src="file:///C:/a.png"></body></html>`,
  });
  await waitFor(() => expect(said).toHaveBeenCalled());
  expect(last()).toBe(
    '# Seguridad\n\nUsa **casco** {_siempre_}\n\n- Uno\n  - Dentro\n- Dos\n\n| Área | Riesgo |\n| Taller | Alto |',
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('Una imagen de lo que pegaste');
});

test('lo pegado con código escondido llega como simple texto', async () => {
  const box = await open('');
  paste(box, {
    'text/html': `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>
      <p class=MsoNormal onclick="alert(1)">Lee <a href="javascript:alert(1)">esto</a></p>
      <iframe src="https://malo.test"></iframe><svg onload="alert(1)"></svg>
      <script>alert(1)</script><img src=x onerror="alert(1)"><o:p></o:p></body></html>`,
  });
  await waitFor(() => expect(said).toHaveBeenCalled());
  expect(last()?.trim()).toBe('Lee esto');
  expect(box.innerHTML).not.toMatch(/javascript:|onclick|onerror|onload|<script|<iframe/i);
});

test('la imagen pegada se sube y queda en su sitio', async () => {
  const box = await open('');
  paste(box, {
    'text/html': `<p>Antes</p><p><img alt="Un casco" src="data:image/png;base64,${btoa('foto')}"></p><p>Después</p>`,
  });
  await waitFor(() =>
    expect(last()).toBe(`Antes\n\n![Un casco](imagen:${id} mediana centro)\n\nDespués`),
  );
});

test('una captura pegada pide qué se ve en ella', async () => {
  const box = await open('');
  paste(box, {}, [new File(['x'], 'captura.png', { type: 'image/png' })]);
  expect(await screen.findByText('captura.png')).toBeInTheDocument();
  const insert = screen.getByRole('button', { name: 'Insertar', hidden: true });
  await userEvent.click(insert);
  expect(screen.getByText('Escribe qué se ve en la imagen.')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Qué se ve en la imagen'), {
    target: { value: 'Un plano' },
  });
  await userEvent.click(insert);
  await waitFor(() => expect(last()).toBe(`![Un plano](imagen:${id} mediana centro)`));
});

test('enlaza otra parte del curso', async () => {
  await open('');
  await userEvent.click(screen.getByRole('button', { name: 'Enlace' }));
  await userEvent.selectOptions(screen.getByLabelText('O una parte de este curso'), 'Tarea 1');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar', hidden: true }));
  await waitFor(() => expect(last()).toBe(`[Tarea 1](curso:${id})`));
});

test('se vacía al enviar', async () => {
  const box = await open('Hola');
  await userEvent.click(screen.getByRole('button', { name: 'Vaciar' }));
  await waitFor(() => expect(box).toHaveTextContent(/^$/));
  expect(said).not.toHaveBeenCalled();
});

test('Google Docs: la negrita que envuelve todo no lo es', () => {
  const { body } = clean(
    '<b style="font-weight:normal;" id="docs-internal-guid-1"><h3>Tema</h3><p><span style="font-weight:700">Ojo</span> aquí</p></b>',
  );
  expect(body.innerHTML).toBe('<h2>Tema</h2><p><span><strong>Ojo</strong></span> aquí</p>');
});

test('las fotos de Word vienen en RTF', () => {
  const hex = '89504e470d0a1a0a'.repeat(8);
  const [found] = rtfImages(`{\\rtf1 {\\pict{\\*\\picprop}\\picw10\\pngblip ${hex}}}`);
  expect(found).toMatch(/^data:image\/png;base64,iVBORw0K/);
});

test('abrir y guardar una pregunta sin tocarla la deja letra por letra, con los ejemplos de todos los tipos', async () => {
  const texts = [
    ...Object.values(kinds).flatMap((k) => [k.sample.stem, k.sample.hint, k.sample.explanation]),
    ...Object.values(samples).flatMap((s) => [s.stem, s.hint, s.explanation]),
    'Halla \\(\\frac{\\var{P}\\var{L}}{4}\\) si P = {P}\n\n[[figura 1]]\n\n| a | b |\n| {2*a} | \\(x\\) |',
  ].filter((text) => text !== '');
  expect(texts.length).toBeGreaterThan(100);
  render(
    <>
      {[...new Set(texts)].map((text) => (
        <TextEditor key={text} size="question" label="x" value={text} onChange={said} />
      ))}
    </>,
  );
  await act(() => new Promise((r) => setTimeout(r, 200)));
  expect(said).not.toHaveBeenCalled();
}, 60_000);

test('en una pregunta: su variable, su figura y una tabla, sin lo de una página', async () => {
  await open('Con * suelto', 'question');
  for (const name of ['Enlace', 'Archivo', 'Video', 'Audio', 'Aviso'])
    expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.getByRole('button', { name: 'Tabla' })).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('{ } Variable'), 'P');
  await waitFor(() => expect(last()).toContain('{P}'));
  await userEvent.click(screen.getByRole('button', { name: 'Imagen' }));
  await waitFor(() => expect(last()).toContain('[[figura 1]]'));
});

test('las llaves de una variable nunca llevan barra, aunque el resto la necesite', async () => {
  const box = await open('', 'question');
  paste(box, { 'text/html': '<p>*a* vale {P} y {2*P}</p>' });
  await waitFor(() => expect(last()).toBe('\\*a\\* vale {P} y {2*P}'));
});
