import { useState } from 'react';

import { PageTitle } from '../../ui/PageTitle';
import { useMay } from '../../permissions';
import { navigate } from '../../router';
import { useFeature, useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { Loaded } from '../../ui/Loaded';
import { Notice } from '../../ui/Notice';
import { Select } from '../../ui/Select';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { courses } from '../api';
import { CourseCard } from '../CourseCard';
import { texts as common } from '../texts';
import { Frame, type Step } from './Frame';
import { Setup } from './Setup';
import { texts } from './texts';

const t = texts.start;

/** «Curso nuevo». Con solo el nombre ya existe, en borrador; lo demás se completa cuando se quiera. */
export function NewCourse({ id }: { id: string | null }) {
  const say = useSay();
  return (
    <section className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <Link
            to="/cursos"
            className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
          >
            {say(common.editor.back)}
          </Link>
          <PageTitle>{say(texts.title)}</PageTitle>
        </div>
        <p className="text-muted max-w-prose text-[0.9375rem]">{say(texts.autosave)}</p>
      </div>
      {id === null ? <Start /> : <Fill id={id} />}
    </section>
  );
}

function Fill({ id }: { id: string }) {
  const [course, error, setCourse] = useLoad((signal) => courses.get(id, signal), id);
  return (
    <Loaded value={course} error={error}>
      {(shown) => (
        <Setup
          course={shown}
          // Al guardar no vuelven los docentes, que solo vienen al abrirlo
          onSaved={(next) => setCourse({ ...shown, ...next })}
          onPublished={() => navigate(`/cursos/${id}`)}
          onLeave={() => navigate(`/cursos/${id}`)}
        />
      )}
    </Loaded>
  );
}

function Start() {
  const say = useSay();
  const prices = [useFeature('sales'), useMay('sales.manage')].every(Boolean);
  const [title, setTitle] = useState('');
  const [from, setFrom] = useState('');
  const [starts, setStarts] = useState('');
  const [list] = useLoad((signal) => courses.cards('', signal), 'desde');
  const source = list?.data.find((c) => c.id === from);
  const form = useSubmit(async () => {
    const { id } = await (from ? courses.copy(from, title, starts || null) : courses.create(title));
    navigate(`/cursos/nuevo/${id}`, { replace: true });
  });
  return (
    <Frame
      steps={(Object.keys(texts.names) as Step[]).filter((key) => key !== 'sale' || prices)}
      step="basic"
      onStep={null}
      preview={<CourseCard to={null} course={{ id: 'nuevo', ...source, title }} />}
    >
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        <h2 className="text-2xl font-bold">{texts.names.basic}</h2>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={say(t.name)}
          hint={say(t.first)}
          value={title}
          maxLength={160}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          error={form.fields.title}
        />
        {list !== null && list.data.length > 0 && (
          <div className="grid gap-1">
            <Select
              label={t.from}
              options={{
                '': say(t.blank),
                ...Object.fromEntries(list.data.map((c) => [c.id, c.title])),
              }}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            {source && <p className="text-muted">{say(t.fromHint)}</p>}
          </div>
        )}
        {source?.starts_on && (
          <Field
            label={t.starts}
            hint={t.startsHint}
            type="date"
            value={starts}
            onChange={(e) => setStarts(e.target.value)}
            error={form.fields.starts_on}
          />
        )}
        <div className="flex flex-wrap items-start justify-end gap-3">
          <Cancel onClose={() => navigate('/cursos')} dirty={title.trim() !== ''} />
          <Button
            type="submit"
            disabled={form.busy || title.trim() === ''}
            reason={title.trim() === '' && t.needsName}
            needs={say(t.name)}
          >
            {t.create}
          </Button>
        </div>
      </form>
    </Frame>
  );
}
