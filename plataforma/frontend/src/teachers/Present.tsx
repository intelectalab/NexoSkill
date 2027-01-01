import { useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { day } from '../dates';
import { Tag } from '../participation/common';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Presentation, type Presentations, type Summary, teacher } from './api';
import { CopyLink } from './CopyLink';
import { SummaryView } from './SummaryView';
import { texts } from './texts';
import { Cut } from '../ui/Cut';

const t = texts.present;

/** «Presentar a mi institución»: el docente la mira antes, y él mismo la envía. */
export function Present() {
  const [data, error, setData] = useLoad(teacher.presentations, 'presentations');
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <p>{t.about}</p>
      </header>
      <Loaded value={data} error={error}>
        {(shown) => (
          <>
            <Make
              data={shown}
              onMade={(p) =>
                setData({
                  ...shown,
                  sent: [p, ...shown.sent],
                  ...(shown.total !== undefined && { total: shown.total + 1 }),
                })
              }
            />
            {shown.sent.length > 0 && (
              <section className="grid grid-cols-[minmax(0,1fr)] gap-2">
                <h2 className="text-2xl font-bold">{t.sent}</h2>
                <Cut shown={shown.sent.length} total={shown.total} last />
                <ul className="sheet divide-line divide-y">
                  {shown.sent.map((p) => (
                    <Sent key={p.id} of={p} onSent={(sent) => setData({ ...shown, sent })} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Loaded>
    </section>
  );
}

function Make({ data, onMade }: { data: Presentations; onMade: (made: Presentation) => void }) {
  const ready = data.courses.filter((c) => c.answers >= data.least);
  const [course, setCourse] = useState(ready[0]?.id ?? '');
  const [institution, setInstitution] = useState('');
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<Summary | null>(null);
  const [made, setMade] = useState<Presentation | null>(null);
  const see = useSubmit(async () => setPreview(await teacher.preview(course)));
  const make = useSubmit(async () => {
    const next = await teacher.present({ course_id: course, institution, message });
    setPreview(null);
    setMade(next);
    onMade(next);
  });

  if (ready.length === 0)
    return (
      <div className="bg-soft grid justify-items-start gap-4 rounded-2xl p-6">
        <p className="text-lg">
          {data.courses[0] ? t.notYet(data.least, data.courses[0].answers) : t.noCourses}
        </p>
        <Button onClick={() => navigate('/cursos')}>{t.toCourses}</Button>
      </div>
    );
  if (made)
    return (
      <div role="status" className="bg-ok-soft grid gap-4 rounded-2xl p-6">
        <p className="text-lg font-semibold">{t.made}</p>
        {made.url && <CopyLink url={made.url} />}
      </div>
    );
  if (preview)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <h2 className="text-2xl font-bold">{t.preview}</h2>
        <div className="border-line grid grid-cols-[minmax(0,1fr)] gap-6 rounded-2xl border-2 p-5 sm:p-8">
          <header className="grid gap-2">
            <p className="text-muted break-words">{texts.page.for(institution)}</p>
            <p className="text-3xl leading-tight font-bold text-balance break-words">
              {texts.page.title(preview.teacher)}
            </p>
            <p className="break-words">{texts.page.course(preview.course, preview.activities)}</p>
            {message && <p className="break-words whitespace-pre-line">{message}</p>}
          </header>
          <SummaryView of={preview} />
        </div>
        {(make.message ?? make.fields.institution ?? make.fields.course_id) && (
          <Notice>{make.message ?? make.fields.institution ?? make.fields.course_id ?? ''}</Notice>
        )}
        <div className="flex flex-wrap gap-3">
          <Button onClick={make.run} disabled={make.busy}>
            {t.make}
          </Button>
          <Button look="plain" onClick={() => setPreview(null)}>
            {t.edit}
          </Button>
        </div>
      </div>
    );
  return (
    <form onSubmit={see.onSubmit} noValidate className="grid gap-5">
      {see.message && <Notice>{see.message}</Notice>}
      <Select
        label={t.course}
        options={Object.fromEntries(ready.map((c) => [c.id, t.option(c.title, c.answers)]))}
        value={course}
        error={see.fields.course_id}
        onChange={(e) => setCourse(e.target.value)}
      />
      <Field
        label={t.institution}
        maxLength={160}
        autoComplete="organization"
        value={institution}
        onChange={(e) => setInstitution(e.target.value)}
      />
      <TextArea
        label={t.message}
        rows={3}
        maxLength={600}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <Button
        type="submit"
        className="justify-self-start"
        disabled={see.busy || institution.trim() === ''}
      >
        {t.see}
      </Button>
    </form>
  );
}

function Sent({ of: p, onSent }: { of: Presentation; onSent: (all: Presentation[]) => void }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <span className="grid min-w-0 flex-1 basis-60">
          <strong className="text-lg break-words">{p.institution}</strong>
          <span className="break-words">{p.course}</span>
          <span className="text-muted">
            {p.revoked ? t.revoked : p.open ? t.until(day(p.expires_at)) : t.expired}
          </span>
        </span>
        <Tag>{p.asked_at ? t.asked : p.opened_at ? t.opened : t.notOpened}</Tag>
      </div>
      {p.url && (
        <>
          <CopyLink url={p.url} />
          <Button look="plain" className="justify-self-start" onClick={() => setLeaving(true)}>
            {t.withdraw}
          </Button>
        </>
      )}
      {leaving && (
        <Confirm
          title={t.withdrawTitle}
          detail={t.withdrawDetail}
          action={t.withdraw}
          onConfirm={() => teacher.withdraw(p.id).then(onSent)}
          onClose={() => setLeaving(false)}
        />
      )}
    </li>
  );
}
