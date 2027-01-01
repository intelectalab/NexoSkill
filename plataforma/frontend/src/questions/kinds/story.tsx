import { Clapperboard, GitFork } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { Check } from '../../ui/Check';
import { Field } from '../../ui/Field';
import { RichText } from '../../ui/RichText';
import { Select } from '../../ui/Select';
import { TextArea } from '../../ui/TextArea';
import { ImageField } from '../ImageField';
import { type Image, sampleImage } from '../images';
import { SaidField } from '../media/SaidField';
import { SaidText } from '../media/SaidText';
import { Picture } from '../Picture';
import { texts } from '../texts';
import { type Chip, defineGame, removeAt, replaceAt, under } from './define';
import { type Option, option, OptionsAnswer, OptionsForm } from './options';
import { moved, Rows } from './rows';

const s = texts.story;
const p = texts.paused;

/** Al cambiar de escena, quien usa teclado o lector de pantalla empieza por ella. */
export function Scene({ at, children }: { at: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current !== at) box.current?.focus();
    shown.current = at;
  }, [at]);
  return (
    <div ref={box} tabIndex={-1} className="grid gap-4 outline-none">
      {children}
    </div>
  );
}

const TextAndImage = ({ image, text }: { image: Image | null; text: string }) => (
  <>
    {image && <Picture key={image.id} image={image} />}
    <div className="text-lg">
      <RichText text={text} />
    </div>
  </>
);

// ---- Decisiones con consecuencias

type Ending = '' | 'good' | 'fair' | 'bad';
interface Choice {
  text: string;
  result: string;
  to: number | null;
}
interface StoryScene {
  image: Image | null;
  text: string;
  ending: Ending;
  options: Choice[];
}
const choice = (text = '', to: number | null = null, result = ''): Choice => ({ text, result, to });
const newScene: StoryScene = {
  image: null,
  text: '',
  ending: '',
  options: [choice(), choice()],
};
const finish = (ending: Ending): StoryScene => ({ ...newScene, ending, options: [] });

/** Al quitar una escena, las decisiones que llevaban a ella quedan por elegir y las demás se corren. */
const withoutScene = (scenes: StoryScene[], at: number) =>
  removeAt(scenes, at).map((scene) => ({
    ...scene,
    options: scene.options.map((o) => ({
      ...o,
      to: o.to === null || o.to === at ? null : o.to > at ? o.to - 1 : o.to,
    })),
  }));

interface Step {
  text: string;
  result: string;
}
const Path = ({ steps }: { steps: Step[] }) => (
  <ol className="grid list-decimal gap-1 pl-6">
    {steps.map((step, i) => (
      <li key={i}>
        <strong>{step.text}</strong>
        {step.result && <p>{step.result}</p>}
      </li>
    ))}
  </ol>
);

export const branchedStory = defineGame<
  { scenes: StoryScene[] },
  object,
  { path: Step[] },
  { image: Image | null; text: string; ending: Ending; options: Chip[]; path: Step[] }
>({
  name: 'Decisiones con consecuencias',
  detail: 'Una historia que cambia según lo que se elige',
  icon: GitFork,
  empty: {
    scenes: [
      { ...newScene, options: [choice('', 1), choice('', 2)] },
      finish('good'),
      finish('bad'),
    ],
  },
  stemHint: 'Por ejemplo: «Decide qué hacer en cada momento».',
  sample: {
    stem: 'Hay humo en el colegio. Decide qué hacer.',
    hint: '',
    explanation:
      'Primero avisa, después sal agachado por la ruta señalada, y nunca vuelvas por tus cosas.',
    content: {
      scenes: [
        {
          image: sampleImage('08'),
          text: 'Sales al pasillo y ves humo al fondo. No hay ningún adulto cerca.',
          ending: '',
          options: [
            choice('Toco la alarma y aviso', 1, 'Suena la alarma y todos se enteran.'),
            choice('Me acerco a ver qué se quema', 2, 'El humo te hace toser y casi no ves.'),
          ],
        },
        {
          image: null,
          text: 'Empiezan a salir de los salones. Dejaste tu mochila adentro.',
          ending: '',
          options: [
            choice('Salgo agachado por la salida señalada', 3, 'Abajo el aire está más limpio.'),
            choice('Vuelvo por mi mochila', 4, 'Pierdes un minuto y el pasillo se llena de humo.'),
          ],
        },
        {
          ...finish('bad'),
          text: 'Respiraste mucho humo y tuvieron que ir a buscarte.',
        },
        {
          ...finish('good'),
          image: sampleImage('09'),
          text: 'Llegas al punto de reunión. Los bomberos apagan el fuego y nadie sale herido.',
        },
        {
          ...finish('fair'),
          text: 'Lograste salir, pero con ayuda. La mochila no valía el riesgo.',
        },
      ],
    },
  },
  Form: ({ value: { scenes }, onChange, errors }) => (
    <Rows
      label={s.label}
      hint={s.hint}
      error={errors.scenes}
      count={scenes.length}
      min={3}
      max={20}
      add={s.add}
      onAdd={() => onChange({ scenes: [...scenes, finish('good')] })}
      onRemove={(i) => onChange({ scenes: withoutScene(scenes, i) })}
    >
      {(i) => {
        const row = scenes[i] ?? newScene;
        const at = `scenes.${String(i)}.`;
        const set = (change: Partial<StoryScene>) =>
          onChange({ scenes: replaceAt(scenes, i, { ...row, ...change }) });
        const setChoice = (j: number, change: Partial<Choice>) =>
          set({
            options: replaceAt(row.options, j, { ...(row.options[j] ?? choice()), ...change }),
          });
        return (
          <>
            <TextArea
              label={s.scene(i + 1)}
              rows={3}
              maxLength={1500}
              value={row.text}
              onChange={(e) => set({ text: e.target.value })}
              error={errors[`${at}text`]}
            />
            <ImageField
              value={row.image}
              optional
              onChange={(image) => set({ image })}
              error={errors[`${at}image`]}
            />
            <Select
              label={s.then(i + 1)}
              options={s.endings}
              value={row.ending}
              onChange={(e) => {
                const ending = e.target.value as Ending;
                set({
                  ending,
                  options:
                    ending !== '' ? [] : row.options.length > 0 ? row.options : newScene.options,
                });
              }}
              error={errors[`${at}ending`]}
            />
            {row.ending === '' ? (
              <Rows
                label={s.choices(i + 1)}
                error={errors[`${at}options`]}
                count={row.options.length}
                min={2}
                max={4}
                add={s.addChoice}
                onAdd={() => set({ options: [...row.options, choice()] })}
                onRemove={(j) => set({ options: removeAt(row.options, j) })}
              >
                {(j) => {
                  const o = row.options[j] ?? choice();
                  return (
                    <>
                      <Field
                        label={s.choice(j + 1)}
                        value={o.text}
                        maxLength={300}
                        onChange={(e) => setChoice(j, { text: e.target.value })}
                        error={errors[`${at}options.${String(j)}.text`]}
                      />
                      <Field
                        label={s.result}
                        value={o.result}
                        maxLength={500}
                        onChange={(e) => setChoice(j, { result: e.target.value })}
                        error={errors[`${at}options.${String(j)}.result`]}
                      />
                      <Select
                        label={s.to}
                        options={{
                          '': s.chooseScene,
                          ...Object.fromEntries(
                            scenes
                              .map((x, n): [string, string] => [
                                String(n),
                                s.sceneName(n + 1, x.text),
                              ])
                              .slice(i + 1),
                          ),
                        }}
                        value={o.to === null ? '' : String(o.to)}
                        onChange={(e) =>
                          setChoice(j, {
                            to: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        error={errors[`${at}options.${String(j)}.to`]}
                      />
                    </>
                  );
                }}
              </Rows>
            ) : (
              errors[`${at}options`] && (
                <p className="text-bad font-semibold">{errors[`${at}options`]}</p>
              )
            )}
          </>
        );
      }}
    </Rows>
  ),
  Play: ({ board, onMove, closed }) => {
    const last = board.path.at(-1);
    return (
      <Scene at={board.path.length}>
        {last && (
          <div className="border-brand-ink border-l-4 pl-4">
            <p>
              {s.chose} <strong>{last.text}</strong>
            </p>
            {last.result && <p>{last.result}</p>}
          </div>
        )}
        <TextAndImage image={board.image} text={board.text} />
        {!closed && (
          <ul className="grid gap-3">
            {board.options.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => onMove({ option: o.id })}
                  className="border-line hover:border-brand-ink hover:bg-soft min-h-14 w-full rounded-xl border-2 px-4 py-3 text-left font-semibold break-words"
                >
                  {o.text}
                </button>
              </li>
            ))}
          </ul>
        )}
        {closed && board.path.length > 1 && (
          <div>
            <h3 className="font-semibold">{s.path}</h3>
            <Path steps={board.path} />
          </div>
        )}
      </Scene>
    );
  },
  Solution: ({ solution }) => (
    <>
      <p>{s.best}</p>
      <Path steps={solution.path} />
    </>
  ),
});

// ---- Escena con pausas

interface PauseForm {
  text: string;
  feedback: string;
  options: Option[];
}
interface Moment {
  image: Image | null;
  text: string;
  question: PauseForm | null;
}
const noPause: PauseForm = { text: '', feedback: '', options: [option('', true), option('')] };
const noMoment: Moment = { image: null, text: '', question: null };

export const pausedScene = defineGame<
  { scenes: Moment[] },
  { total: number; length: number },
  { pauses: { text: string; right: string }[] },
  {
    number: number;
    image: Image | null;
    text: string;
    hits: number;
    pause: {
      text: string;
      options: Chip[];
      picked: string | null;
      right: string | null;
      note: string;
    } | null;
  }
>({
  name: 'Escena con pausas',
  detail: 'Una historia con imágenes que se detiene a preguntar',
  icon: Clapperboard,
  empty: { scenes: [{ ...noMoment, question: noPause }, noMoment] },
  stemHint: 'Por ejemplo: «Mira qué pasa con el agua y responde en cada pausa».',
  sample: {
    stem: 'Sigue el viaje del agua y responde en cada pausa.',
    hint: '',
    explanation:
      'El agua se evapora, se condensa en nubes, cae como lluvia y vuelve al mar por los ríos.',
    content: {
      scenes: [
        {
          image: sampleImage('05'),
          text: 'El sol calienta el mar durante todo el día.',
          question: {
            text: '¿Qué le pasa a una parte del agua?',
            feedback: 'Con el calor, el agua líquida pasa a vapor: se evapora.',
            options: [option('Se evapora y sube', true), option('Se congela'), option('Se hunde')],
          },
        },
        {
          image: sampleImage('06'),
          text: 'El vapor sube, se enfría y se junta en gotitas. Así se forma una nube.',
          question: null,
        },
        {
          image: sampleImage('07'),
          text: 'El viento empuja la nube hacia la montaña, donde hace más frío.',
          question: {
            text: '¿Adónde irá el agua que cae?',
            feedback: 'Baja por los ríos hasta el mar, y el ciclo empieza otra vez.',
            options: [
              option('Vuelve al mar por los ríos', true),
              option('Desaparece'),
              option('Se queda siempre en la montaña'),
            ],
          },
        },
      ],
    },
  },
  Form: ({ value: { scenes }, onChange, errors }) => (
    <Rows
      label={p.label}
      hint={p.hint}
      error={errors.scenes}
      count={scenes.length}
      min={1}
      max={12}
      add={p.add}
      onAdd={() => onChange({ scenes: [...scenes, noMoment] })}
      onRemove={(i) => onChange({ scenes: removeAt(scenes, i) })}
      onMove={(from, to) => onChange({ scenes: moved(scenes, from, to) })}
    >
      {(i) => {
        const row = scenes[i] ?? noMoment;
        const at = `scenes.${String(i)}.`;
        const set = (change: Partial<Moment>) =>
          onChange({ scenes: replaceAt(scenes, i, { ...row, ...change }) });
        const { question } = row;
        return (
          <>
            <TextArea
              label={p.moment(i + 1)}
              rows={3}
              maxLength={1500}
              value={row.text}
              onChange={(e) => set({ text: e.target.value })}
              error={errors[`${at}text`]}
            />
            <ImageField
              value={row.image}
              optional
              onChange={(image) => set({ image })}
              error={errors[`${at}image`]}
            />
            <Check
              checked={question !== null}
              onChange={(e) => set({ question: e.target.checked ? noPause : null })}
            >
              {p.stopHere}
            </Check>
            {question && (
              <>
                <Field
                  label={p.question(i + 1)}
                  value={question.text}
                  maxLength={500}
                  onChange={(e) => set({ question: { ...question, text: e.target.value } })}
                  error={errors[`${at}question.text`]}
                />
                <OptionsForm
                  value={question}
                  onChange={({ options }) => set({ question: { ...question, options } })}
                  errors={under(errors, `${at}question.`)}
                  many={false}
                  max={5}
                  explain={false}
                />
                <SaidField
                  label={p.feedback}
                  hint={p.feedbackHint}
                  value={question.feedback}
                  onChange={(feedback) => set({ question: { ...question, feedback } })}
                  error={errors[`${at}question.feedback`]}
                />
              </>
            )}
          </>
        );
      }}
    </Rows>
  ),
  Play: ({ prompt, board, onMove, closed }) => (
    <Scene at={board.number}>
      <p className="text-muted">{p.progress(board.number, prompt.length)}</p>
      <TextAndImage image={board.image} text={board.text} />
      {board.pause && (
        <Pause key={board.number} pause={board.pause} onPick={(pick) => onMove({ pick })} />
      )}
      {!closed && (board.pause === null || board.pause.picked !== null) && (
        <Button className="justify-self-start" onClick={() => onMove({ next: true })}>
          {board.number < prompt.length ? p.next : p.finish}
        </Button>
      )}
      {closed && <p className="font-semibold">{p.hits(board.hits, prompt.total)}</p>}
    </Scene>
  ),
  Solution: ({ solution }) => (
    <dl className="grid gap-1">
      {solution.pauses.map((pause, i) => (
        <div key={i}>
          <dt>{pause.text}</dt>
          <dd className="font-semibold">{pause.right}</dd>
        </div>
      ))}
    </dl>
  ),
});

function Pause({
  pause,
  onPick,
}: {
  pause: {
    text: string;
    options: Chip[];
    picked: string | null;
    right: string | null;
    note: string;
  };
  onPick: (id: string) => void;
}) {
  const [chosen, setChosen] = useState(pause.picked ?? '');
  const done = pause.picked !== null;
  const right = pause.picked === pause.right;
  return (
    <div className="bg-soft grid gap-4 rounded-2xl p-4">
      <OptionsAnswer
        prompt={pause}
        many={false}
        chosen={[chosen]}
        onPick={setChosen}
        disabled={done}
        legend={<span className="text-ink text-lg font-semibold">{pause.text}</span>}
      />
      <div role="status" className="empty:hidden">
        {done && (
          <>
            <p className={`font-bold ${right ? 'text-ok' : 'text-bad'}`}>
              {right
                ? p.right
                : p.wrong(pause.options.find((o) => o.id === pause.right)?.text ?? '')}
            </p>
            {pause.note && <SaidText text={pause.note} />}
          </>
        )}
      </div>
      {!done && (
        <Button
          className="justify-self-start"
          disabled={chosen === ''}
          onClick={() => onPick(chosen)}
        >
          {p.answer}
        </Button>
      )}
    </div>
  );
}
