import { useState } from 'react';

import { request } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { PhotoField } from './PhotoField';
import { texts } from './texts';
import { welcomeFor } from './welcome';

const t = texts.entrance;

/** El mensaje y la foto que ve quien va a ingresar. */
export function EntranceForm({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const [title, setTitle] = useState(institution.login_title ?? '');
  const [text, setText] = useState(institution.login_text ?? '');
  const [saved, setSaved] = useState(false);
  const usual = welcomeFor({ ...institution, login_title: null, login_text: null });
  const form = useSubmit(async () => {
    const { data } = await request<{ data: Pick<Institution, 'login_title' | 'login_text'> }>(
      'PUT',
      '/institution/entrance',
      { body: { login_title: title, login_text: text } },
    );
    onSaved(data);
    setSaved(true);
  });

  return (
    <section className="border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5">
      <div>
        <h2 className="text-2xl font-bold">{t.heading}</h2>
        <p className="text-muted">{t.detail}</p>
      </div>
      <PhotoField
        photo={institution.photo ?? null}
        path="/institution/entrance/photo"
        label={t.photo}
        hint={t.photoHint}
        alt={t.photoAlt}
        onSaved={(photo) => onSaved({ photo })}
      />
      <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.title}
          hint={t.usual(usual.title)}
          value={title}
          maxLength={90}
          onChange={(e) => {
            setTitle(e.target.value);
            setSaved(false);
          }}
          error={form.fields.login_title}
        />
        <TextArea
          label={t.text}
          hint={t.usual(usual.text)}
          value={text}
          maxLength={300}
          rows={3}
          onChange={(e) => {
            setText(e.target.value);
            setSaved(false);
          }}
          error={form.fields.login_text}
        />
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={form.busy}>
            {t.save}
          </Button>
          <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
            {saved && t.saved}
          </p>
        </div>
      </form>
    </section>
  );
}
