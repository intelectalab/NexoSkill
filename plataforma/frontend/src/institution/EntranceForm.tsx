import { useState } from 'react';

import { request } from '../http';
import { brandColors, doorVariables } from '../theme/brand';
import { DOOR_LOGOS, DOORS, type Look, PLAIN_LOOK } from '../theme/look';
import { Button } from '../ui/Button';
import { HistoryButtons, useHistory } from '../ui/live/History';
import { Swap } from '../ui/live/Swap';
import { Words } from '../ui/live/Words';
import { Notice } from '../ui/Notice';
import { Scene } from '../ui/Scene';
import { useSubmit } from '../ui/useSubmit';
import type { Institution } from './api';
import { ColorField } from './ColorField';
import { texts as looks } from './lookTexts';
import { texts } from './texts';
import { welcomeFor } from './welcome';

const t = texts.entrance;
const s = texts.signIn;

interface Draft {
  title: string;
  text: string;
  look: Look;
}
const upload = async <K extends string>(path: string, name: K, file: File) => {
  const body = new FormData();
  body.set(name, file);
  return (await request<{ data: Record<K, string> }>('POST', path, { body })).data[name];
};

/**
 * La página de ingreso, como se verá: se escribe sobre ella, se cambian su logo y su foto, y se elige de qué lado va.
 * Los textos y el lugar se ven afuera al guardar; el logo y la foto, al subirlos.
 */
export function EntranceForm({
  institution,
  onSaved,
}: {
  institution: Institution;
  onSaved: (changes: Partial<Institution>) => void;
}) {
  const [draft, setDraft] = useState<Draft>({
    title: institution.login_title ?? '',
    text: institution.login_text ?? '',
    look: institution.look ?? PLAIN_LOOK,
  });
  const [saved, setSaved] = useState(false);
  const own = institution.own_brand !== false;
  const usual = welcomeFor({ ...institution, login_title: null, login_text: null });
  const history = useHistory(draft, (next) => {
    setDraft(next);
    setSaved(false);
  });
  const change = (next: Partial<Draft>, tag = '') => {
    history.mark(tag);
    setDraft({ ...draft, ...next });
    setSaved(false);
  };
  const setLook = (next: Partial<Look>, tag = '') =>
    change({ look: { ...draft.look, ...next } }, tag);
  const form = useSubmit(async () => {
    const { data } = await request<{ data: Pick<Institution, 'login_title' | 'login_text'> }>(
      'PUT',
      '/institution/entrance',
      { body: { login_title: draft.title, login_text: draft.text } },
    );
    let look: Partial<Institution> = {};
    if (JSON.stringify(draft.look) !== JSON.stringify(institution.look ?? PLAIN_LOOK))
      look = (
        await request<{ data: Partial<Institution> }>('PUT', '/institution/appearance', {
          body: {
            brand_color: institution.brand_color,
            style: institution.style ?? 'COVER',
            look: draft.look,
          },
        })
      ).data;
    onSaved({ ...data, ...look });
    setSaved(true);
  });

  const { look } = draft;
  const door = look.door ?? 'LEFT';
  const size = look.door_logo ?? 'NORMAL';
  const { logo } = institution;
  const photo = institution.photo ?? null;
  const pill =
    'border-line bg-surface has-checked:border-brand-ink flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border-2 px-3 font-semibold has-focus-visible:outline-2';
  const choice = <T extends string>(
    legend: string,
    name: string,
    options: readonly T[],
    names: Record<T, string>,
    value: T,
    pick: (one: T) => void,
  ) => (
    <fieldset>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((one) => (
          <label key={one} className={pill}>
            <input
              type="radio"
              name={name}
              checked={value === one}
              onChange={() => pick(one)}
              className="accent-brand size-5"
            />
            {names[one]}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const tag = (
    <div className="grid justify-items-start gap-3">
      <span className="bg-label text-label-ink grid max-w-full gap-2 rounded-sm px-5 py-3">
        {logo && (
          <img
            src={logo}
            alt=""
            className={`max-w-full object-contain ${size === 'LARGE' ? 'max-h-32' : size === 'SMALL' ? 'max-h-10' : 'max-h-20'}`}
          />
        )}
        <span className="font-display text-xl leading-tight font-bold break-words">
          {institution.name}
        </span>
      </span>
      <Swap
        label={t.logo}
        says={[t.addLogo, t.changeLogo]}
        has={Boolean(logo)}
        send={async (file) => onSaved({ logo: await upload('/institution/logo', 'logo', file) })}
        onRemove={() =>
          void request('DELETE', '/institution/logo').then(() => onSaved({ logo: null }))
        }
      />
    </div>
  );
  const box = (
    <div className="bg-surface text-ink grid content-center gap-4 px-6 py-8 @2xl:px-10">
      <p className="text-2xl font-bold">{s.title}</p>
      <div inert className="grid gap-4">
        {[s.identifier, s.password].map((label) => (
          <span key={label} className="grid gap-1">
            <span className="font-semibold">{label}</span>
            <span className="border-muted block h-11 rounded-xl border" />
          </span>
        ))}
        <span className="bg-brand text-on-brand rounded-button min-h-12 content-center text-center font-semibold">
          {s.submit}
        </span>
      </div>
    </div>
  );

  return (
    <section
      aria-label={t.heading}
      className="border-box-line bg-box grid min-w-0 content-start gap-4 rounded-2xl border p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-2xl font-bold">{t.heading}</h2>
          <p className="text-muted">{t.touch}</p>
        </div>
        <HistoryButtons undo={history.undo} redo={history.redo} />
      </div>
      {form.message && <Notice>{form.message}</Notice>}
      <form onSubmit={form.onSubmit} className="grid min-w-0 gap-5" noValidate>
        <div
          style={doorVariables(look)}
          className="border-line @container min-w-0 overflow-hidden rounded-2xl border"
        >
          <div
            className={`grid ${door === 'LEFT' ? '@3xl:grid-cols-[11fr_9fr]' : door === 'RIGHT' ? '@3xl:grid-cols-[9fr_11fr]' : ''}`}
          >
            <div
              className={`relative isolate grid content-between gap-6 overflow-hidden p-6 @2xl:p-10 ${door === 'NONE' ? (look.door_color ? 'bg-side text-side-ink' : 'bg-page') : `bg-side text-side-ink ${look.door_color ? '' : 'clean:bg-brand-tint'}`} ${door === 'RIGHT' ? '@3xl:order-2' : ''}`}
            >
              {photo && door !== 'NONE' && (
                <>
                  <img
                    src={photo}
                    alt=""
                    className="absolute inset-0 -z-10 size-full object-cover"
                  />
                  <span className="from-side via-side/85 to-side/20 absolute inset-0 -z-10 bg-linear-to-b via-55%" />
                </>
              )}
              {tag}
              {door !== 'NONE' && (
                <>
                  <div className="grid justify-items-start gap-3">
                    <p className="font-display text-3xl leading-tight font-bold @4xl:text-4xl">
                      <Words
                        label={t.title}
                        placeholder={usual.title}
                        value={draft.title}
                        maxLength={90}
                        invalid={Boolean(form.fields.login_title)}
                        onChange={(title) => change({ title }, 'title')}
                      />
                    </p>
                    <p className="text-lg">
                      <Words
                        label={t.text}
                        placeholder={usual.text}
                        value={draft.text}
                        maxLength={300}
                        multiline
                        invalid={Boolean(form.fields.login_text)}
                        onChange={(text) => change({ text }, 'text')}
                      />
                    </p>
                    {[form.fields.login_title, form.fields.login_text].map(
                      (wrong) =>
                        wrong && (
                          <p
                            key={wrong}
                            className="bg-bad-soft text-bad rounded-lg px-3 py-1 font-semibold"
                          >
                            {wrong}
                          </p>
                        ),
                    )}
                  </div>
                  {!photo && (
                    <Scene
                      name={institution.level}
                      className="clean:text-brand mx-auto h-44 w-full max-w-md"
                    />
                  )}
                  <Swap
                    label={t.photo}
                    has={photo !== null}
                    send={async (file) =>
                      onSaved({ photo: await upload('/institution/entrance/photo', 'photo', file) })
                    }
                    onRemove={() =>
                      void request('DELETE', '/institution/entrance/photo').then(() =>
                        onSaved({ photo: null }),
                      )
                    }
                  />
                </>
              )}
            </div>
            {box}
          </div>
        </div>
        <p className="text-muted">
          {t.atOnce} {t.photoHint} {t.rights}
        </p>
        {own && (
          <div className="grid gap-5 lg:grid-cols-3">
            {choice(looks.door, 'entrance_door', DOORS, looks.doors, door, (one) =>
              setLook({ door: one === 'LEFT' ? null : one }),
            )}
            {choice(looks.doorLogo, 'entrance_logo', DOOR_LOGOS, looks.doorLogos, size, (one) =>
              setLook({ door_logo: one === 'NORMAL' ? null : one }),
            )}
            <div className="max-w-60">
              <ColorField
                names={looks.door_color}
                value={look.door_color ?? look.frame ?? brandColors(institution.brand_color).side}
                onChange={(color) => setLook({ door_color: color }, 'color')}
                error={form.fields['look.door_color']}
              />
              {look.door_color && (
                <button
                  type="button"
                  onClick={() => setLook({ door_color: null })}
                  className="text-brand-ink min-h-11 font-semibold"
                >
                  {looks.automatic}
                </button>
              )}
            </div>
          </div>
        )}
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
