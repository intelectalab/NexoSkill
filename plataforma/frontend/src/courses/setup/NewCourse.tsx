import { useEffect, useState } from 'react';

import { useMay } from '../../permissions';
import { navigate } from '../../router';
import { useSay } from '../../template';
import { Button } from '../../ui/Button';
import { Cancel } from '../../ui/Cancel';
import { Field } from '../../ui/Field';
import { Link } from '../../ui/Link';
import { Notice } from '../../ui/Notice';
import { PageNote, PageTitle } from '../../ui/PageTitle';
import { Select } from '../../ui/Select';
import { Switch } from '../../ui/Switch';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { courses } from '../api';
import { texts as common } from '../texts';
import { CategoryField } from './CategoryField';
import { Pair } from './controls';
import { texts } from './texts';

const t = texts.start;

/** «Curso nuevo»: con el nombre basta. Nace visible, como en Moodle, y se abre para ponerle contenido. */
export function NewCourse({ id }: { id: string | null }) {
  // La dirección que usaban los pasos de antes
  useEffect(() => {
    if (id !== null) navigate(`/cursos/${id}/ajustes`, { replace: true });
  }, [id]);
  return id === null ? <Start /> : null;
}

function Start() {
  const say = useSay();
  const [title, setTitle] = useState('');
  const [short, setShort] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [starts, setStarts] = useState('');
  const [list] = useLoad((signal) => courses.cards('', signal), 'desde');
  const source = list?.data.find((c) => c.id === from);
  const shows = useMay('courses.publish');
  const [picked, setPicked] = useState<boolean | null>(null);
  // Una copia trae contenido y fechas de otra edición: si no se dice otra cosa, primero se revisa
  const visible = shows && (picked ?? from === '');
  const form = useSubmit(async () => {
    const short_name = short.trim() || null;
    const { id } = await (from
      ? courses.copy(from, title, starts || null, { short_name, visible })
      : courses.create({ title, short_name, category: category || null, visible }));
    navigate(`/cursos/${id}`, { replace: true, open: 'edit' });
  });
  return (
    <section className="grid gap-5">
      <div>
        <Link
          to="/cursos"
          className="text-brand-ink inline-flex min-h-11 items-center font-semibold"
        >
          {say(common.editor.back)}
        </Link>
        <PageTitle>{say(texts.title)}</PageTitle>
        <PageNote>{say(t.first)}</PageNote>
      </div>
      <form
        onSubmit={form.onSubmit}
        className="border-line bg-surface grid gap-5 rounded-2xl border p-5"
        noValidate
      >
        {form.message && <Notice>{form.message}</Notice>}
        <Pair>
          <Field
            label={say(t.name)}
            value={title}
            maxLength={160}
            autoFocus
            onChange={(e) => setTitle(e.target.value)}
            error={form.fields.title}
          />
          <Field
            label={texts.basic.short}
            hint={texts.basic.shortHint}
            value={short}
            maxLength={30}
            autoComplete="off"
            onChange={(e) => setShort(e.target.value)}
            error={form.fields.short_name}
          />
          {/* La copia trae la suya */}
          {!source && (
            <CategoryField
              eager
              value={category}
              known={list === null ? null : (list.categories ?? [])}
              onChange={setCategory}
              error={form.fields.category}
            />
          )}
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
        </Pair>
        <div>
          {shows && <Switch label={say(texts.visible.label)} on={visible} onChange={setPicked} />}
          <p className="text-muted">
            {say(
              !shows
                ? texts.visible.newWaits
                : visible
                  ? texts.visible.newOn
                  : texts.visible.newOff,
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-3">
          <Button
            type="submit"
            disabled={form.busy || title.trim() === ''}
            reason={title.trim() === '' && t.needsName}
            needs={say(t.name)}
          >
            {say(t.create)}
          </Button>
          <Cancel onClose={() => navigate('/cursos')} dirty={title.trim() !== ''} />
        </div>
      </form>
    </section>
  );
}
