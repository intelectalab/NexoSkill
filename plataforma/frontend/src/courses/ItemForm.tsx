import { useContext, useEffect, useState } from 'react';

import { WriteMaterial } from '../ai/WriteMaterial';
import { HowToButton } from '../institution/HowTo';
import { guideForItem } from '../institution/itemGuides';
import type { SharedSettings } from '../participation/api';
import { Survey } from '../participation/Survey';
import { SurveySettings } from '../participation/SurveyFields';
import { PersonId } from '../permissions';
import { TemplateContext, useSay } from '../template';
import { levelOfStudents } from '../theme/level';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { type TextWriter, TextWriterContext } from '../ui/text/writer';
import { useSubmit } from '../ui/useSubmit';
import { courses, type Draft, type DraftItem, type ItemType } from './api';
import { conditionTexts, namesIn } from './conditionTexts';
import { ItemSettings } from './form/ItemSettings';
import { useKept } from './form/keep';
import { OwnFields } from './form/OwnFields';
import { type Starter, starters } from './form/starters';
import { StudentView, SurveyView } from './form/StudentView';
import { startValues, toInput, type Values } from './form/values';
import { texts } from './texts';

const t = texts.item;
type Part = keyof typeof t.surveyParts;

const time = (at: string) =>
  new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

/** El formulario de un elemento, a pantalla completa: a la izquierda lo suyo y a la derecha los ajustes. */
export function ItemForm({
  course,
  sectionId,
  type,
  item,
  kinder = false,
  onSaved,
  onClose,
}: {
  course: Draft;
  sectionId: string;
  type: ItemType;
  item: DraftItem | null;
  /** Lo que un niño no hace, como escribir o subir archivos, no se pregunta. */
  kinder?: boolean;
  onSaved: (draft: Draft) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const person = useContext(PersonId);
  const [begun] = useState(() => startValues(type, sectionId, item));
  const kept = useKept<Values>(
    `${person}:${course.id}:${item?.id ?? type}`,
    item ? JSON.stringify(item) : '',
    () => begun,
  );
  const { values } = kept;
  // El módulo pudo borrarse mientras el borrador esperaba
  const v = course.sections.some((s) => s.id === values.section)
    ? values
    : { ...values, section: sectionId };
  const [seeing, setSeeing] = useState(false);
  const [part, setPart] = useState<Part>('questions');
  const [asking, setAsking] = useState<Starter | null>(null);
  const change = (next: (now: Values) => Partial<Values>) =>
    kept.change((now) => ({ ...now, ...next(now) }));

  const form = useSubmit(async () => {
    const input = toInput(type, v);
    const next = await (item
      ? courses.updateItem(item.id, input)
      : courses.addItem(course.id, input));
    kept.forget();
    onSaved(next);
  });

  // Que el primer error quede a la vista, aunque esté en otra parte del formulario
  useEffect(() => {
    if (Object.keys(form.fields).length === 0) return;
    document.querySelector('#elemento [aria-invalid="true"]')?.scrollIntoView({ block: 'center' });
  }, [form.fields, part]);
  // Con llaves: hay navegadores donde scrollIntoView devuelve una promesa, y un efecto no debe devolverla
  useEffect(() => {
    document.getElementById('elemento')?.scrollIntoView({ block: 'start' });
  }, []);

  const { ai = false } = useContext(TemplateContext);
  const writer: TextWriter = ({ onDone, onClose: closeWriter }) => (
    // Dentro de su ventana no se vuelve a ofrecer
    <TextWriterContext value={null}>
      <WriteMaterial
        inText
        courseId={course.id}
        level={kinder ? 'KINDER' : (course.level ?? levelOfStudents())}
        onAdd={({ text }) => {
          onDone(text);
          return Promise.resolve();
        }}
        onClose={closeWriter}
      />
    </TextWriterContext>
  );
  const { titles, groups } = namesIn(course);
  const { after, conditions } = v.rule;
  const opens = [
    after !== null && titles[after] && texts.editor.after(titles[after]),
    conditions && conditionTexts.summary(conditions, titles, groups),
  ].filter((one) => typeof one === 'string');
  const [name, detail] = texts.types[type];
  // El curso solo lo arma quien enseña o administra: la ayuda es la misma para los dos
  const guide = guideForItem('TEACHER', type);
  const blank: Starter = {
    name: t.blank,
    values: (now) => {
      const { title, text, pages, shared, quiz, task } = startValues(type, sectionId, null);
      // Las preguntas que ya eligió no son de la plantilla
      const { questions, picks } = now.quiz;
      return { title, text, pages, shared, quiz: { ...quiz, questions, picks }, task };
    },
  };
  // A un niño pequeño no se le pide un informe ni se le puntúa con niveles
  const choices = item === null && !(kinder && type === 'TASK') ? starters[type] : undefined;
  const begin = [...(choices ?? []), blank];
  const written = JSON.stringify(v) !== JSON.stringify(begun);
  const [used, setUsed] = useState<string | null>(null);
  const start = (starter: Starter) => {
    change(starter.values);
    setUsed(starter.name);
  };
  const pick = (starter: Starter) => {
    if (written && used === null) setAsking(starter);
    else start(starter);
  };
  const survey = type === 'SURVEY' ? (v.shared as SharedSettings['SURVEY']) : null;
  const status = kept.savedAt && t.kept(time(kept.savedAt));

  return (
    <section id="elemento" className="grid scroll-mt-20 gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-muted break-words">{course.title}</p>
          <div className="flex flex-wrap items-center gap-x-3">
            <h1 className="text-3xl font-bold">{name}</h1>
            {guide && <HowToButton guide={guide} name={name} />}
          </div>
          <p className="text-muted">{say(detail)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button look="plain" onClick={onClose}>
            {texts.cancel}
          </Button>
          {type !== 'CERTIFICATE' && survey === null && (
            <Button look="plain" onClick={() => setSeeing(true)}>
              {say(t.see)}
            </Button>
          )}
          <Button
            disabled={form.busy}
            onClick={() => {
              setPart('questions');
              form.run();
            }}
          >
            {t.save}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 empty:hidden">
        {kept.resumed && (
          <>
            <p className="font-semibold">{t.resumed}</p>
            <Button
              look="plain"
              onClick={() => {
                kept.restart();
                setUsed(null);
              }}
            >
              {t.restart}
            </Button>
          </>
        )}
        {status && (
          <p role="status" className="text-muted">
            {status}
          </p>
        )}
      </div>
      {form.message && <Notice>{form.message}</Notice>}

      {survey && (
        <div className="flex flex-wrap gap-2">
          {(Object.keys(t.surveyParts) as Part[]).map((key) => (
            <Button
              key={key}
              look={part === key ? 'main' : 'plain'}
              aria-pressed={part === key}
              onClick={() => setPart(key)}
            >
              {say(t.surveyParts[key])}
            </Button>
          ))}
        </div>
      )}

      {part === 'student' && survey ? (
        <SurveyView survey={survey} />
      ) : part === 'results' && survey ? (
        item === null || course.version === null ? (
          <p className="text-muted text-lg">{t.noResults}</p>
        ) : (
          <Survey courseId={course.id} itemId={item.id} />
        )
      ) : (
        // Solo los campos: la vista del alumno tiene su propio formulario, y al probarla no se guarda nada
        <form
          onSubmit={form.onSubmit}
          noValidate
          className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18.5rem]"
        >
          <TextWriterContext value={ai ? writer : null}>
            <div className="grid min-w-0 gap-5">
              {choices && type !== 'TEXT' && (
                <Begin
                  list={begin}
                  used={used}
                  big={survey !== null}
                  label={type === 'QUIZ' ? t.beginRules : t.begin}
                  onPick={pick}
                />
              )}
              <Field
                label={t.title}
                value={v.title}
                maxLength={160}
                placeholder={t.examples[type]}
                onChange={(e) => {
                  const title = e.target.value;
                  change(() => ({ title }));
                }}
                error={form.fields.title}
                autoFocus
              />
              <OwnFields
                key={used}
                courseId={course.id}
                type={type}
                kinder={kinder}
                level={kinder ? 'KINDER' : (course.level ?? levelOfStudents())}
                fresh={item === null}
                values={v}
                opens={opens}
                onChange={change}
                errors={form.fields}
              />
            </div>
            <div className="grid gap-5">
              <ItemSettings
                course={course}
                type={type}
                item={item}
                kinder={kinder}
                values={v}
                onChange={(next) => change(() => next)}
                errors={form.fields}
              >
                {survey && (
                  <SurveySettings
                    value={survey}
                    onChange={(shared) => change(() => ({ shared }))}
                  />
                )}
              </ItemSettings>
              {choices && type === 'TEXT' && (
                <section
                  aria-label={t.whereToBegin}
                  className="border-line bg-surface grid gap-3 rounded-2xl border p-5"
                >
                  <h2 className="text-xl font-bold">{t.whereToBegin}</h2>
                  {begin.map((s) => (
                    <Button
                      key={s.name}
                      look="plain"
                      className="py-2 text-left"
                      aria-pressed={used === s.name}
                      onClick={() => pick(s)}
                    >
                      {s.name}
                      {s.detail && (
                        <span className="text-muted block text-[0.9375rem] font-normal">
                          {s.detail}
                        </span>
                      )}
                    </Button>
                  ))}
                </section>
              )}
            </div>
          </TextWriterContext>
        </form>
      )}

      {seeing && (
        <StudentView courseId={course.id} type={type} values={v} onClose={() => setSeeing(false)} />
      )}
      {asking && (
        <Confirm
          title={t.replace(asking.name)}
          detail={t.replaceDetail}
          action={t.replaceAction}
          onConfirm={() => {
            start(asking);
            return Promise.resolve();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </section>
  );
}

/** Plantillas: un punto de partida que después se cambia. */
function Begin({
  list,
  used,
  big,
  label,
  onPick,
}: {
  list: Starter[];
  used: string | null;
  big: boolean;
  label: string;
  onPick: (starter: Starter) => void;
}) {
  const say = useSay();
  if (big)
    return (
      <section
        aria-label={t.template}
        className="border-line bg-surface grid gap-3 rounded-2xl border p-5"
      >
        <h2 className="text-lg font-bold">{t.template}</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => (
            <button
              key={s.name}
              type="button"
              aria-pressed={used === s.name}
              onClick={() => onPick(s)}
              className={`min-h-16 rounded-xl border px-4 py-3 text-left ${used === s.name ? 'border-brand-ink bg-brand-tint' : 'border-line hover:border-brand-ink'}`}
            >
              <span className="block font-semibold">{say(s.name)}</span>
              <span className="text-muted text-[0.9375rem]">{say(s.detail ?? t.blankDetail)}</span>
            </button>
          ))}
        </div>
      </section>
    );
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{label}</span>
      {list.map((s) => (
        <Button
          key={s.name}
          look="plain"
          className="px-4"
          title={s.detail}
          aria-pressed={used === s.name}
          onClick={() => onPick(s)}
        >
          {say(s.name)}
        </Button>
      ))}
    </div>
  );
}
