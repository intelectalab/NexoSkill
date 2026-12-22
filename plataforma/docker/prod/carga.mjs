// 300 alumnos a la vez: entran, miran su curso y rinden un cuestionario de 10 preguntas.
//   CLAVE=… URL=https://carga.nexoskill.localhost:5243 node docker/prod/carga.mjs
import { Agent, request as send } from 'node:https';

const url = new URL(process.env.URL ?? 'https://carga.nexoskill.localhost:5243');
const password = process.env.CLAVE;
const students = Number(process.env.ALUMNOS ?? 300);
const arrive = Number(process.env.LLEGADA ?? 20) * 1000;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const think = (min, max) => wait(1000 * (min + Math.random() * (max - min)));
const times = {};
const failures = {};

/** El navegador de una persona: su cookie, su conexión y lo que tarda cada respuesta. */
function browser() {
  const agent = new Agent({ keepAlive: true, maxSockets: 4, rejectUnauthorized: false, servername: url.hostname });
  const cookies = {};
  const call = (method, path, body, name = path) =>
    new Promise((resolve) => {
      const started = performance.now();
      const data = body && JSON.stringify(body);
      const finish = (status, text) => {
        (times[`${method} ${name}`] ??= []).push(performance.now() - started);
        if (status === 0 || status >= 400) {
          const key = `${method} ${name} → ${status} ${text.slice(0, 120)}`;
          failures[key] = (failures[key] ?? 0) + 1;
        }
        let json = null;
        try { json = JSON.parse(text); } catch { /* sin cuerpo */ }
        resolve({ status, json });
      };
      const req = send({ agent, host: '127.0.0.1', port: url.port || 443, method, path: `/api/v1${path}`, timeout: 30000,
        headers: { Host: url.host, Accept: 'application/json', Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '),
          'X-XSRF-TOKEN': decodeURIComponent(cookies['XSRF-TOKEN'] ?? ''), ...(data && { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }) } },
      (res) => {
        for (const c of res.headers['set-cookie'] ?? []) {
          const [pair] = c.split(';');
          cookies[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1);
        }
        let text = '';
        res.setEncoding('utf8').on('data', (d) => (text += d)).on('end', () => finish(res.statusCode, text));
      });
      req.on('timeout', () => req.destroy(new Error('30 s sin respuesta'))).on('error', (e) => finish(0, e.message));
      req.end(data);
    });
  return { call, close: () => agent.destroy() };
}

async function signIn(b, who) {
  await Promise.all([b.call('GET', '/institution'), b.call('GET', '/session')]);
  return b.call('POST', '/session', { identifier: `${who}@carga.test`, password });
}

async function prepare() {
  const b = browser();
  await signIn(b, 'docente');
  const must = async (...args) => {
    const r = await b.call(...args);
    if (r.status >= 400) throw new Error(`${args[0]} ${args[1]}: ${r.status} ${JSON.stringify(r.json)}`);
    return { ...r.json?.data, topic_id: r.json?.topic_id };
  };
  const bank = (await must('GET', '/bank')).id;
  const topic = (await must('POST', `/banks/${bank}/topics`, { unit: 'Geografía', title: `Capitales ${Date.now()}` })).topic_id;
  const questions = [];
  for (let n = 1; n <= 10; n++) {
    questions.push((await must('POST', `/banks/${bank}/questions`, { topic_id: topic, level: 1, kind: 'single', stem: `¿Cuál es la capital número ${n}?`, hint: '', explanation: 'Está en el atlas.', publish: true, content: CONTENT })).id);
  }
  const course = await must('POST', '/courses', { title: 'Geografía' });
  const items = await must('POST', `/courses/${course.id}/items`, { section_id: course.sections[0].id, type: 'QUIZ', title: 'Capitales', rule: {},
    graded: { questions: questions.map((id) => ({ id, points: 2 })), minutes: 30, attempts: 9, policy: 'BEST', shuffle: true, answers: 'END' } });
  await must('POST', `/courses/${course.id}/participants`, { list: Array.from({ length: 300 }, (_, i) => `alumno${i + 1}@carga.test`).join('\n') });
  await must('POST', `/courses/${course.id}/publish`);
  b.close();
  return { course: course.id, quiz: items.sections[0].items[0].id };
}

async function student(n, { course, quiz }) {
  await wait(Math.random() * arrive);
  const b = browser();
  const inside = await signIn(b, `alumno${n}`);
  if (inside.status !== 200) return b.close();
  await Promise.all([b.call('GET', '/learn/courses'), b.call('GET', '/notices')]);
  await think(1, 3);
  await b.call('GET', `/learn/courses/${course}`, null, '/learn/courses/:curso');
  await think(1, 3);
  const path = `/learn/courses/${course}/quizzes/${quiz}`;
  await b.call('GET', path, null, '/learn/…/quizzes/:id');
  const attempt = (await b.call('POST', `${path}/attempts`, {}, '/learn/…/attempts')).json?.data;
  for (const q of attempt?.questions ?? []) {
    await think(1, 5);
    const options = q.prompt.options;
    await b.call('PUT', `/quiz-attempts/${attempt.id}/questions/${q.id}`, { response: { selected: options[Math.floor(Math.random() * options.length)].id } }, '/quiz-attempts/…/questions/:id');
  }
  if (attempt) {
    await b.call('POST', `/quiz-attempts/${attempt.id}/finish`, {}, '/quiz-attempts/:id/finish');
    await b.call('GET', `${path}/attempts/${attempt.id}`, null, '/learn/…/attempts/:id');
    done++;
  }
  await b.call('GET', '/learn/grades');
  b.close();
}

const CONTENT = { options: [{ text: 'Lima', correct: true, feedback: '' }, { text: 'Quito', correct: false, feedback: '' }, { text: 'Bogotá', correct: false, feedback: '' }, { text: 'La Paz', correct: false, feedback: '' }] };
let done = 0;
const where = process.env.CURSO ? { course: process.env.CURSO.split('/')[0], quiz: process.env.CURSO.split('/')[1] } : await prepare();
console.log(`CURSO=${where.course}/${where.quiz}`);
for (const k of Object.keys(times)) delete times[k];
const started = performance.now();
await Promise.all(Array.from({ length: students }, (_, i) => student(i + 1, where)));

const at = (list, p) => Math.round(list[Math.min(list.length - 1, Math.floor(list.length * p))]);
const all = Object.values(times).flat();
const seconds = (performance.now() - started) / 1000;
console.table(Object.fromEntries([...Object.entries(times), ['TODO', all]].map(([k, list]) => {
  list.sort((a, b) => a - b);
  return [k, { veces: list.length, 'mitad ms': at(list, 0.5), 'p95 ms': at(list, 0.95), 'máximo ms': at(list, 1) }];
})));
console.log(`${done} de ${students} terminaron · ${Math.round(seconds)} s · ${Math.round(all.length / seconds)} peticiones por segundo`);
console.log(Object.keys(failures).length ? failures : 'Sin errores');
process.exitCode = done === students && Object.keys(failures).length === 0 ? 0 : 1;
