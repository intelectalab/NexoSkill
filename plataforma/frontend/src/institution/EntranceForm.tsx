import { useState } from 'react';

import { asApiError, request } from '../http';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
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
    <section className="border-line grid gap-5 border-t pt-6">
      <div>
        <h2 className="text-2xl font-bold">{t.heading}</h2>
        <p className="text-muted">{t.detail}</p>
      </div>
      <Photo photo={institution.photo ?? null} onSaved={(photo) => onSaved({ photo })} />
      <form onSubmit={form.onSubmit} className="grid max-w-2xl gap-5" noValidate>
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

function Photo({
  photo,
  onSaved,
}: {
  photo: string | null;
  onSaved: (photo: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (file: File | null) => {
    setBusy(true);
    setError(null);
    try {
      const path = '/institution/entrance/photo';
      if (file) {
        const body = new FormData();
        body.set('photo', file);
        onSaved((await request<{ data: { photo: string } }>('POST', path, { body })).data.photo);
      } else {
        await request('DELETE', path);
        onSaved(null);
      }
    } catch (e) {
      const failure = asApiError(e);
      setError(failure.fields.photo ?? failure.message);
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-6">
      {photo && <img src={photo} alt={t.photoAlt} className="h-32 w-48 rounded-xl object-cover" />}
      <div className="grid gap-2">
        <Field
          label={t.photo}
          hint={t.photoHint}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null;
            e.target.value = '';
            if (file) void send(file);
          }}
          error={error ?? undefined}
          className="py-2.5"
        />
        {photo && (
          <Button
            look="plain"
            disabled={busy}
            className="justify-self-start"
            onClick={() => void send(null)}
          >
            {t.removePhoto}
          </Button>
        )}
      </div>
    </div>
  );
}
