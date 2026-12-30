import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { LearningMap, PracticeSession, State, Topic } from './api';
import { ErrorReview, Errors } from './Errors';
import { MyPath } from './MyPath';
import { ideaOf } from './ideaOf';
import { inCourse } from './place';
import { Practice } from './Practice';
import { PracticePages } from './PracticePages';
import { Session } from './Session';
import { phraseFor, tones } from './tone';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const data = (value: unknown) => () => json({ data: value });
let routes: Record<string, () => Response>;
const calls: { key: string; body: unknown }[] = [];
const sent = (key: string) => calls.filter((c) => c.key === key).map((c) => c.body);

beforeEach(() => {
  calls.length = 0;
  history.replaceState(null, '', '/mi-ruta');
  window.scrollTo = () => undefined;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = `${init.method ?? 'GET'} ${url.replace('/api/v1/practice', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    const route = routes[key];
    return route ? Promise.resolve(route()) : Promise.reject(new Error(`Sin respuesta: ${key}`));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const topic = (id: string, over: Partial<Topic> = {}): Topic => ({
  id,
  unit: 'Geografía',
  title: `Tema ${id}`,
  course: 'Historia',
  mine: true,
  added: false,
  state: 'NONE',
  mastered: 0,
  total: 2,
  next: 1,
  levels: ([1, 2, 3, 4, 5] as const).map((level) => ({
    level,
    state: level < 3 ? 'NONE' : 'EMPTY',
  })),
  ...over,
});
const map = (topics: Topic[], over: Partial<LearningMap> = {}): LearningMap => ({
  topics,
  current: topics.find((x) => x.mine && x.state !== 'MASTERED')?.id ?? null,
  errors: 0,
  today: 0,
  streak: { weeks: 0, days: 0 },
  ...over,
});
const session = (over: Partial<PracticeSession> = {}): PracticeSession => ({
  id: 'p',
  level: 2,
  topic: { id: 'a', title: 'Capitales', unit: 'Geografía', concept: 'Una **capital** es…' },
  finished: false,
  state: null,
  harder: 4,
  easier: 1,
  summary: null,
  questions: [
    {
      id: 'q',
      kind: 'short_text',
      prompt: { stem: '¿Capital del Perú?', max_length: 80 },
      response: null,
      result: null,
      topic: { id: 'a', title: 'Capitales', level: 2 },
    },
  ],
  ...over,
});
const closed = (state: 'CORRECT' | 'WRONG') => ({
  state,
  fraction: state === 'CORRECT' ? 1 : 0,
  feedback: [],
  solution: { texts: ['Lima'] },
  explanation: 'Se fundó en 1535.',
});

it('Mi ruta y Practicar muestran el mismo estado de cada tema', async () => {
  const states: State[] = ['MASTERED', 'REVIEW', 'STARTED', 'NONE'];
  routes = { 'GET ': data(map(states.map((state) => topic(state, { state })))) };
  const names = ['Dominado', 'Por repasar', 'En curso', 'Sin empezar'];

  const path = render(<MyPath title="Mi ruta" />);
  const steps = await screen.findAllByRole('button', { name: /^Tema/ });
  steps.forEach((step, i) => expect(step).toHaveTextContent(names[i] ?? '?'));
  expect(steps[1]).toHaveAttribute('aria-current', 'step');
  expect(screen.getByRole('region', { name: 'Sigue aquí' })).toHaveTextContent('Tema REVIEW');
  path.unmount();

  render(<Practice />);
  const titles = await screen.findAllByRole('heading', { level: 3 });
  titles.forEach((title, i) => expect(title.closest('li')).toHaveTextContent(names[i] ?? '?'));
});

it('tocar un tema de la ruta abre el nivel que le toca', async () => {
  routes = {
    'GET ': data(map([topic('a', { next: 2, state: 'STARTED', mastered: 1 })])),
    'POST /sessions': data(session()),
  };
  render(<MyPath title="Mi ruta" />);
  await userEvent.click(await screen.findByRole('button', { name: /^Tema a/ }));
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 2 }]);
  expect(location.pathname).toBe('/mi-ruta/sesion/p');
});

it('una ruta vacía dice cómo se llena', async () => {
  routes = { 'GET ': data(map([topic('a', { mine: false, course: null })])) };
  render(<MyPath title="Mi ruta" />);
  expect(await screen.findByText('Tu ruta todavía está vacía.')).toBeInTheDocument();
  expect(screen.queryByText('Tema a')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Buscar un tema' })).toHaveAttribute(
    'href',
    '/mi-ruta/temas',
  );
});

it('con 40 temas abre solo la unidad donde va, y el buscador no mira las tildes', async () => {
  const many = Array.from({ length: 40 }, (_, i) =>
    topic(String(i), { unit: `Unidad ${String(Math.floor(i / 8) + 1)}` }),
  );
  many[20] = topic('x', { unit: 'Unidad 3', title: 'Ecuación lineal' });
  routes = { 'GET ': data(map(many)) };
  const path = render(<MyPath title="Mi ruta" />);
  await screen.findByRole('region', { name: 'Sigue aquí' });
  const open = () => [...document.querySelectorAll('details')].map((d) => d.open);
  expect(open()).toEqual([true, false, false, false, false]);
  path.unmount();

  render(<Practice />);
  await userEvent.type(await screen.findByLabelText('Buscar tema'), 'ecuacion');
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Ecuación lineal',
  ]);
  expect(open()).toEqual([true]);
  await userEvent.type(screen.getByLabelText('Buscar tema'), 'zzz');
  expect(screen.getByText('Ningún tema coincide.')).toBeInTheDocument();
});

it('un nivel sin preguntas no se puede tocar, y si ya no quedan se dice por qué', async () => {
  routes = {
    'GET ': data(map([topic('a')], { errors: 2, streak: { weeks: 3, days: 1 }, today: 1 })),
    'POST /sessions': () =>
      json(
        { code: 'NOTHING_TO_PRACTICE', message: 'Aquí ya no hay preguntas para practicar.' },
        409,
      ),
  };
  render(<Practice />);
  expect(await screen.findByText('3 semanas seguidas practicando')).toBeInTheDocument();
  expect(screen.getByText('Hoy: 1 pregunta')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '2 errores por repasar' })).toBeInTheDocument();
  const row = screen.getByRole('heading', { name: 'Tema a' }).closest('li') as HTMLElement;
  expect(within(row).getAllByRole('button')).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: 'Tema a, nivel 2: sin empezar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Aquí ya no hay preguntas');
  expect(location.pathname).toBe('/mi-ruta');
});

it('agrega y quita un tema del banco general sin moverlo de lugar', async () => {
  const general = topic('a', { mine: false, course: null });
  routes = {
    'GET ': data(map([general])),
    'PUT /topics/a': data(map([])),
    'DELETE /topics/a': data(map([])),
  };
  render(<Practice />);
  await userEvent.click(await screen.findByRole('button', { name: 'Agregar a mi ruta: Tema a' }));
  const remove = await screen.findByRole('button', { name: 'Quitar de mi ruta: Tema a' });
  expect(remove).toHaveFocus();
  await userEvent.click(remove);
  expect(await screen.findByRole('button', { name: /^Agregar a mi ruta/ })).toBeInTheDocument();
});

it('da la pista al primer fallo, y al terminar dice cómo quedó el nivel', async () => {
  const answers = [
    {
      result: {
        state: 'RETRY',
        fraction: 0,
        feedback: [],
        hint: 'Está en la costa.',
        discarded: [],
      },
      finished: false,
      counted: null,
      state: null,
    },
    { result: closed('WRONG'), finished: true, counted: 'WRONG', state: 'REVIEW' },
  ];
  routes = {
    'GET /sessions/p': data(session()),
    'POST /sessions/p/questions/q': () => json({ data: answers.shift() }),
    'POST /sessions': data(session({ id: 'otra' })),
  };
  render(<Session id="p" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Empezar: 1 ejercicio' }));
  await userEvent.type(await screen.findByRole('textbox'), 'Cusco{Enter}');
  expect(await screen.findByText('Está en la costa.')).toBeInTheDocument();
  expect(screen.queryByText('Se fundó en 1535.')).not.toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox'), '!{Enter}');
  expect(await screen.findByText('Se fundó en 1535.')).toBeInTheDocument();
  expect(screen.getByText('La guardamos en tus errores por repasar.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Ver resultado' }));
  expect(screen.getByText('0 de 1 correctas')).toBeInTheDocument();
  expect(screen.getByText(/El nivel 2 queda por repasar/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Subir/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Practicar otra vez' }));
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 2 }]);
  expect(location.pathname).toBe('/mi-ruta/sesion/otra');
});

it('si domina el nivel, ofrece subir al siguiente que tiene preguntas', async () => {
  routes = {
    'GET /sessions/p': data(session()),
    'POST /sessions/p/questions/q': data({
      result: closed('CORRECT'),
      finished: true,
      counted: 'CLEAN',
      state: 'MASTERED',
    }),
    'POST /sessions': data(session({ id: 'otra' })),
  };
  render(<Session id="p" />);
  await userEvent.click(await screen.findByRole('button', { name: 'Empezar: 1 ejercicio' }));
  await userEvent.type(await screen.findByRole('textbox'), 'Lima{Enter}');
  expect(await screen.findByText('Nivel dominado')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Ver resultado' }));
  await userEvent.click(screen.getByRole('button', { name: 'Subir al nivel 4' }));
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 4 }]);
});

it('los errores dicen cuánto falta, se repasan juntos y se puede ver la última respuesta', async () => {
  const error = { topic: 'Capitales', level: 2, times: 1, streak: 1 };
  routes = {
    'GET /errors': data([{ ...error, id: 'e', stem: '¿Capital del Perú?' }]),
    'POST /errors/sessions': data(session({ topic: null, level: null })),
    'GET /errors/e': data({
      ...session().questions[0],
      response: { text: 'Cusco' },
      result: closed('WRONG'),
    }),
  };
  const list = render(<Errors />);
  expect(await screen.findByText('Falta 1 acierto')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Capital del Perú/ })).toHaveTextContent('Fallada 1 vez');
  await userEvent.click(screen.getByRole('button', { name: 'Repasar 1 pregunta' }));
  expect(location.pathname).toBe('/mi-ruta/sesion/p');
  list.unmount();

  render(<ErrorReview id="e" />);
  expect(await screen.findByDisplayValue('Cusco')).toBeDisabled();
  expect(screen.getByText('Se fundó en 1535.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Comprobar' })).not.toBeInTheDocument();
});

it('en el curso se practican sus temas y los del banco general, con sus niveles a la vista', async () => {
  history.replaceState(null, '', '/cursos/c/practicar');
  routes = {
    'GET ?course=c': data(
      map(
        [
          topic('a', { state: 'STARTED', mastered: 1, next: 2 }),
          topic('b', { course: null, mine: false }),
        ],
        { errors: 3 },
      ),
    ),
    'POST /sessions': data(session()),
  };
  render(<PracticePages place={inCourse('c')} />);
  expect(await screen.findByText('¿Qué quieres practicar?')).toBeInTheDocument();
  expect(screen.getByText('Geografía · 1 de 2 niveles')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /^Cuaderno de errores/ })).toHaveAttribute(
    'href',
    '/cursos/c/practicar/errores',
  );
  expect(screen.queryByText('Tema b')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Banco de preguntas' }));
  expect(screen.getByRole('button', { name: 'Empezar: Tema b' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'De este curso' }));
  await userEvent.click(screen.getByRole('button', { name: 'Continuar: Tema a' }));
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 2 }]);
  expect(location.pathname).toBe('/cursos/c/practicar/sesion/p');
});

it('el cuaderno de errores de un curso trae y repasa solo los suyos', async () => {
  history.replaceState(null, '', '/cursos/c/practicar/errores');
  routes = {
    'GET /errors?course=c': data([
      { id: 'e', topic: 'Capitales', level: 2, times: 1, streak: 0, stem: '¿Cuál?' },
    ]),
    'POST /errors/sessions?course=c': data(session({ topic: null, level: null })),
  };
  render(<PracticePages place={inCourse('c')} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Repasar 1 pregunta' }));
  expect(location.pathname).toBe('/cursos/c/practicar/sesion/p');
});

const CONCEPT =
  'Deriva término a término.\n\n## Ejemplo\n\n1. 2x + 7\n2. 2\n\n## Recuerda\n\nUn número solo desaparece.';

it('separa el ejemplo de la idea, y sin ejemplo no inventa uno', () => {
  expect(ideaOf(CONCEPT)).toEqual({
    idea: 'Deriva término a término.\n\n## Recuerda\n\nUn número solo desaparece.',
    example: '1. 2x + 7\n2. 2',
  });
  expect(ideaOf('Solo la idea').example).toBe('');
});

it('primero la idea; durante el ejercicio se vuelve a mirar sin perder lo escrito', async () => {
  const topic = { id: 'a', title: 'Derivadas', unit: 'Cálculo', concept: CONCEPT };
  routes = { 'GET /sessions/p': data(session({ topic })) };
  render(<Session id="p" />);
  expect(await screen.findByText('Ejemplo')).toBeInTheDocument();
  expect(screen.getByText('Derivadas · Nivel 2')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Empezar: 1 ejercicio' }));
  await userEvent.type(screen.getByRole('textbox'), 'Li');
  await userEvent.click(screen.getByText('Ver la idea y un ejemplo'));
  expect(screen.getByText('Ejemplo')).toBeVisible();
  expect(screen.getByRole('textbox')).toHaveValue('Li');
  expect(screen.getByRole('link', { name: 'Salir' })).toHaveAttribute('href', '/mi-ruta');
});

it('al repasar errores dice cuántos son, y no hay idea que mirar', async () => {
  routes = { 'GET /sessions/p': data(session({ topic: null, level: null })) };
  render(<Session id="p" />);
  expect(await screen.findByText(/Hoy: 1 error por repasar, unos 2 minutos/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Empezar: 1 ejercicio' }));
  expect(screen.getByRole('textbox')).toBeInTheDocument();
  expect(screen.queryByText('Ver la idea')).not.toBeInTheDocument();
});

it('se completa solo con teclado', async () => {
  routes = {
    'GET /sessions/p': data(session()),
    'POST /sessions/p/questions/q': data({
      result: closed('CORRECT'),
      finished: true,
      counted: 'CLEAN',
      state: 'STARTED',
    }),
  };
  render(<Session id="p" />);
  screen
    .getByRole('button', {
      name: await screen.findByText('Empezar: 1 ejercicio').then((b) => b.textContent),
    })
    .focus();
  await userEvent.keyboard('{Enter}');
  while (document.activeElement?.tagName !== 'INPUT') await userEvent.tab();
  await userEvent.keyboard('Lima{Enter}');
  expect(await screen.findByText('Se fundó en 1535.')).toBeInTheDocument();
  await userEvent.tab();
  expect(screen.getByRole('button', { name: 'Ver resultado' })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  expect(screen.getByText('1 de 1 correctas')).toBeInTheDocument();
});

const many = (n: number, over: Partial<PracticeSession> = {}) => {
  const [first] = session().questions;
  if (!first) throw new Error('Falta la pregunta');
  return session({
    questions: Array.from({ length: n }, (_, i) => ({ ...first, id: `q${String(i)}` })),
    ...over,
  });
};
/** Responde las que se pidan, todas con lo mismo. */
async function answerAll(n: number) {
  await userEvent.click(await screen.findByRole('button', { name: /^Empezar: / }));
  for (let i = 0; i < n; i += 1) {
    await userEvent.type(await screen.findByRole('textbox'), 'Lima{Enter}');
    await screen.findByText('Se fundó en 1535.');
    if (i < n - 1) await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  }
}
const always = (counted: 'CLEAN' | 'WRONG', n: number) =>
  Object.fromEntries(
    Array.from({ length: n }, (_, i) => [
      `POST /sessions/p/questions/q${String(i)}`,
      data({
        result: closed(counted === 'CLEAN' ? 'CORRECT' : 'WRONG'),
        finished: false,
        counted,
        state: 'STARTED',
      }),
    ]),
  );

it('dos errores seguidos en el tema ofrecen algo más directo, sin decir que baja', async () => {
  routes = {
    'GET /sessions/p': data(many(4)),
    ...always('WRONG', 2),
    'POST /sessions': data(session({ id: 'otra' })),
  };
  render(<Session id="p" />);
  await answerAll(1);
  expect(screen.queryByRole('button', { name: 'Practicar algo más directo' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  await userEvent.type(await screen.findByRole('textbox'), 'Lima{Enter}');
  await userEvent.click(await screen.findByRole('button', { name: 'Practicar algo más directo' }));
  expect(document.body).not.toHaveTextContent(/baj(a|as|aste|ar)\b/i);
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 1 }]);
});

it('tres aciertos sin ayuda ofrecen subir; con dos, todavía no', async () => {
  routes = { 'GET /sessions/p': data(many(4)), ...always('CLEAN', 3) };
  render(<Session id="p" />);
  await answerAll(3);
  expect(screen.getByRole('button', { name: 'Subir al nivel 4' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^Pregunta 2/ }));
  expect(screen.queryByRole('button', { name: 'Subir al nivel 4' })).toBeNull();
});

it('un repaso dice de qué tema es, y al final lo que domina y lo que vuelve', async () => {
  const [question] = session().questions;
  if (!question) throw new Error('Falta la pregunta');
  const other = { ...question, topic: { id: 'b', title: 'Ríos', level: 1 as const } };
  routes = {
    'GET /sessions/p': data(
      session({
        finished: true,
        questions: [other],
        summary: {
          mastered: [{ topic: 'Capitales', level: 2 }],
          review: [{ topic: 'Ríos', on: '2099-03-05' }],
        },
      }),
    ),
  };
  render(<Session id="p" />);
  expect(await screen.findByText('Capitales, nivel 2')).toBeInTheDocument();
  expect(screen.getByText(/Ríos: .*5 de marzo de 2099/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Terminar' })).toHaveAttribute('href', '/mi-ruta');
  await userEvent.click(screen.getByRole('button', { name: 'Revisar mis respuestas' }));
  expect(screen.getByText('Repaso: Ríos')).toBeInTheDocument();
});

it('a los niños se les habla corto, con voz y estrellas, sin puntaje', async () => {
  document.documentElement.dataset.level = 'PRIMARY';
  window.speechSynthesis = { cancel: vi.fn(), speak: vi.fn() } as unknown as SpeechSynthesis;
  routes = {
    'GET /sessions/p': data(session({ finished: true })),
  };
  render(<Session id="p" />);
  expect(await screen.findByRole('img', { name: '1 estrella' })).toBeInTheDocument();
  expect(screen.queryByText(/correctas/)).toBeNull();
  delete document.documentElement.dataset.level;
});

it('cada público tiene al menos doce frases de cada caso, y en una sesión no se repiten', () => {
  for (const tone of Object.values(tones))
    for (const phrases of [tone.right, tone.wrong]) {
      const said = Array.from({ length: 12 }, (_, i) => phraseFor(phrases, 'sesion', i, 'Ríos'));
      expect(new Set(said).size).toBe(12);
    }
});

it('cada tema dice cuántas preguntas tiene, en qué niveles y de dónde sale', async () => {
  routes = {
    'GET ': data(
      map([
        topic('a', { title: 'Álgebra', questions: 12 }),
        topic('b', { mine: false, course: null, questions: 1, test: true }),
        topic('c', { added: true, course: null, proposed: 2 }),
      ]),
    ),
  };
  render(<Practice />);
  expect(
    await screen.findByText('12 preguntas · niveles 1 y 2 · De tu curso Historia'),
  ).toBeInTheDocument();
  expect(screen.getByText('1 pregunta · niveles 1 y 2 · Del banco general')).toBeInTheDocument();
  expect(screen.getByText('Agregado por ti')).toBeInTheDocument();
  expect(screen.getByText('Tu prueba propone empezar por el nivel 2.')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '¿Por dónde empiezo?: Tema b' })).toHaveAttribute(
    'href',
    '/mi-ruta/nivel/b',
  );
  // Con pocos temas también se busca, sin importar las tildes
  await userEvent.type(screen.getByLabelText('Buscar tema'), 'algebra');
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Álgebra',
  ]);
});

it('en el curso, buscar mira también en los temas abiertos', async () => {
  const own = topic('a', { title: 'Incas' });
  const open = topic('b', { title: 'Ecuaciones', mine: false, course: null });
  routes = { 'GET ?course=c': data(map([own, open])) };
  history.replaceState(null, '', '/cursos/c/practicar');
  render(<PracticePages place={inCourse('c')} />);
  expect(await screen.findByRole('heading', { name: 'Incas' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Ecuaciones' })).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Buscar tema'), 'ecuacion');
  expect(screen.getByRole('heading', { name: 'Ecuaciones' })).toBeInTheDocument();
});

it('la prueba de nivel de un tema propone un nivel y lo abre', async () => {
  const question = {
    id: 'q',
    kind: 'short_text',
    prompt: { stem: '¿Capital del Perú?', max_length: 80 },
    response: null,
    result: null,
  };
  routes = {
    'POST /topics/a/level': data({ id: 'n', topic: 'Capitales', total: 5, answered: 4, question }),
    'POST /level/n/questions/q': data({
      id: 'n',
      total: 5,
      answered: 5,
      question: null,
      result: { right: 3, difficulty: 'MIDDLE', level: 3 },
    }),
    'POST /sessions': data(session()),
  };
  history.replaceState(null, '', '/mi-ruta/nivel/a');
  render(<PracticePages place={{ base: '/mi-ruta', course: null }} />);
  expect(await screen.findByRole('heading', { name: 'Tu nivel en Capitales' })).toBeInTheDocument();
  await userEvent.type(await screen.findByRole('textbox'), 'Lima{Enter}');
  expect(
    await screen.findByRole('heading', { name: 'Empieza por el nivel 3' }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Practicar nivel 3' }));
  expect(sent('POST /sessions')).toEqual([{ topic_id: 'a', level: 3 }]);
});
