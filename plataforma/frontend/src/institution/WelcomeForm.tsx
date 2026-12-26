import { useState } from 'react';

import { request } from '../http';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { PhotoField } from './PhotoField';
import { texts as t } from './templateTexts';
import { type HomeWelcome, welcome } from './HomeWelcome';

/** La bienvenida que el alumno ve arriba de su inicio. */
export function WelcomeForm() {
  const say = useSay();
  const [now, error, setNow] = useLoad(welcome.show, 'welcome');
  return (
    <section className="border-box-line bg-box grid content-start gap-4 rounded-2xl border p-5">
      <div>
        <h2 className="text-2xl font-bold">{t.welcome}</h2>
        <p className="text-muted">{say(t.welcomeHint)}</p>
      </div>
      <Loaded value={now} error={error}>
        {(value) => (
          <>
            <PhotoField
              photo={value.photo}
              path="/institution/welcome/photo"
              label={t.welcomePhoto}
              hint={t.welcomePhotoHint}
              alt={t.welcomePhotoAlt}
              onSaved={(photo) => setNow({ ...value, photo })}
            />
            <Text value={value} onSaved={setNow} />
          </>
        )}
      </Loaded>
    </section>
  );
}

function Text({ value, onSaved }: { value: HomeWelcome; onSaved: (next: HomeWelcome) => void }) {
  const [text, setText] = useState(value.text ?? '');
  const [saved, setSaved] = useState(false);
  const form = useSubmit(async () => {
    const { data } = await request<{ data: HomeWelcome }>('PUT', '/institution/welcome', {
      body: { text },
    });
    onSaved(data);
    setSaved(true);
  });
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-3">
      {form.message && <Notice>{form.message}</Notice>}
      <TextArea
        label={t.welcomeText}
        rows={2}
        maxLength={200}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        error={form.fields.text}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={form.busy}>
          {t.welcomeSave}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && t.welcomeSaved}
        </p>
      </div>
    </form>
  );
}
