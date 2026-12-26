import { useEffect, useState } from 'react';

import { type ApiError, asApiError } from '../http';
import type { Institution, Me } from '../institution/api';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { guest } from './api';
import { texts } from './texts';

const t = texts.door;

/** El enlace que repartió un docente: se entra con un apodo, sin cuenta. */
export function GuestDoor({
  institution,
  link,
  me,
  onEnter,
  onBack,
}: {
  institution: Institution;
  link: string;
  /** Quien ya tenía su cuenta abierta en este equipo. */
  me: Me | null;
  onEnter: (course: string) => Promise<void>;
  onBack: () => void;
}) {
  const [about, setAbout] = useState<Awaited<ReturnType<typeof guest.look>> | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [way, setWay] = useState<'known' | 'nickname' | 'code'>('nickname');
  const [value, setValue] = useState('');

  useEffect(() => {
    let current = true;
    guest.look(link).then(
      (next) => {
        if (!current) return;
        setAbout(next);
        if (next.nickname !== null) setWay('known');
      },
      (e: unknown) => current && setError(asApiError(e)),
    );
    return () => {
      current = false;
    };
  }, [link]);

  const form = useSubmit(async () => {
    const { course_id } = await (way === 'known'
      ? guest.back()
      : way === 'code'
        ? guest.code(link, value)
        : guest.enter(link, value));
    await onEnter(course_id);
  });
  const go = (next: typeof way) => {
    setWay(next);
    setValue('');
  };

  if (about === null)
    return (
      <Card owner={institution} title={error ? t.closed : texts.entry.opening}>
        {error && (
          <>
            <Notice>{error.message}</Notice>
            <Button look="plain" className="justify-self-start" onClick={onBack}>
              {t.toSignIn}
            </Button>
          </>
        )}
      </Card>
    );
  const code = way === 'code';
  return (
    <Card owner={institution} title={t.title}>
      <p className="text-lg break-words">{t.about(about.teacher, about.course)}</p>
      {me && !me.guest && <p className="bg-warn-soft rounded-xl p-4">{t.inside(me.first_name)}</p>}
      {form.message && <Notice>{form.message}</Notice>}
      <form onSubmit={form.onSubmit} noValidate className="grid gap-5">
        {way === 'known' ? (
          <Button type="submit" disabled={form.busy} className="break-words">
            {t.again(about.nickname ?? '')}
          </Button>
        ) : (
          <>
            <Field
              key={way}
              label={code ? t.code : t.nickname}
              hint={code ? t.codeHint : t.hint}
              autoComplete="off"
              autoCapitalize={code ? 'characters' : 'words'}
              spellCheck={false}
              maxLength={code ? 20 : 30}
              value={value}
              error={form.fields[code ? 'code' : 'nickname']}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
            />
            <Button type="submit" disabled={form.busy || value.trim() === ''}>
              {t.enter}
            </Button>
          </>
        )}
      </form>
      <button
        type="button"
        onClick={() => go(way === 'nickname' ? 'code' : 'nickname')}
        className="text-brand-ink min-h-11 justify-self-start text-left font-semibold underline"
      >
        {way === 'nickname' ? t.haveCode : way === 'code' ? t.noCode : t.other}
      </button>
      <p className="text-muted">{t.kept}</p>
    </Card>
  );
}
