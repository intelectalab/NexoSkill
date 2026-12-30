import { ArrowLeft, X } from 'lucide-react';
import { useDeferredValue, useState } from 'react';

import { type Put, StyleCard, StyleEditor } from '../institution/StyleEditor';
import { texts as look } from '../institution/lookTexts';
import type { FullStyle } from '../theme/presets';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Confirm } from '../ui/Confirm';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { api } from './api';
import { EmbedSites } from './EmbedSites';
import { type SavedStyle, stylesApi, stylesTexts as t } from './stylesApi';

/** El equipo arma el estilo de una institución sin entrar a su aula. */
export function StylePage({ id }: { id: string }) {
  const [one, error, setOne] = useLoad((signal) => stylesApi.of(id, signal), id);
  return (
    <main className="page-frame grid gap-5">
      <Link
        to="/instituciones"
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold no-underline"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </Link>
      <Loaded value={one} error={error}>
        {(shown) => (
          <>
            <StyleEditor
              name={shown.name}
              logo={null}
              level={shown.level}
              classic={shown.classic_look}
              now={{ brand_color: shown.brand_color, style: shown.style, look: shown.look }}
              onSave={async (draft) => setOne(await stylesApi.put(id, draft))}
              header={
                <>
                  <PageTitle>{t.title(shown.name)}</PageTitle>
                  <PageNote>{t.detail}</PageNote>
                  {!shown.own_brand && (
                    <p className="bg-warn-soft text-warn mt-2 rounded-xl p-4 font-semibold">
                      {t.noBrand}
                    </p>
                  )}
                </>
              }
              ready={(draft, put) => (
                <>
                  <Saved draft={draft} put={put} />
                  <CopyFrom except={id} put={put} />
                </>
              )}
            />
            <EmbedSites of={shown} onSaved={setOne} />
          </>
        )}
      </Loaded>
    </main>
  );
}

/** Los que guardó el equipo, para repetirlos en cualquier institución. */
function Saved({ draft, put }: { draft: FullStyle; put: Put }) {
  const [list, error, setList] = useLoad(stylesApi.saved, 'styles');
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<SavedStyle | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const keep = useSubmit(async () => {
    setList(await stylesApi.save(name.trim(), draft));
    setDone(t.kept(name.trim()));
    setName('');
  });
  return (
    <div className="grid gap-3">
      <h3 className="text-lg font-bold">{t.mine}</h3>
      <Loaded value={list} error={error}>
        {(all) =>
          all.length === 0 ? (
            <p className="text-muted">{t.none}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2.5">
              {all.map((one) => (
                <li key={one.id} className="relative grid">
                  <StyleCard
                    title={one.name}
                    preset={one}
                    onPick={() =>
                      put(
                        { brand_color: one.brand_color, style: one.style, look: one.look },
                        look.picked(one.name),
                      )
                    }
                  />
                  <Check
                    aria-label={t.shareOf(one.name)}
                    checked={one.shared === true}
                    onChange={(e) =>
                      void stylesApi.share(one.id, e.target.checked).then(setList, () => undefined)
                    }
                  >
                    {t.share}
                  </Check>
                  <button
                    type="button"
                    aria-label={t.remove(one.name)}
                    onClick={() => setRemoving(one)}
                    className="bg-surface border-line absolute -top-2 -right-2 grid size-8 place-items-center rounded-full border"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-52">
          <Field
            label={t.name}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            error={keep.fields.name}
          />
        </div>
        <Button look="plain" disabled={keep.busy || name.trim() === ''} onClick={keep.run}>
          {t.keep}
        </Button>
      </div>
      {keep.message && <Notice>{keep.message}</Notice>}
      <p role="status" className={done ? 'text-ok font-semibold' : 'sr-only'}>
        {done}
      </p>
      {removing && (
        <Confirm
          title={`${t.remove(removing.name)}?`}
          detail={t.removeDetail}
          action={t.removeAction}
          onConfirm={async () => setList(await stylesApi.remove(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

function CopyFrom({ except, put }: { except: string; put: Put }) {
  const [typed, setTyped] = useState('');
  const query = useDeferredValue(typed.trim());
  const [found] = useLoad(
    (signal) => (query === '' ? Promise.resolve(null) : api.institutions(query, 1, signal)),
    query,
  );
  const [error, setError] = useState(false);
  const others = found?.data.filter((one) => one.id !== except) ?? null;
  return (
    <div className="grid gap-3">
      <h3 className="text-lg font-bold">{t.copy}</h3>
      <Field
        label={t.search}
        type="search"
        value={typed}
        maxLength={100}
        onChange={(e) => setTyped(e.target.value)}
      />
      {error && <Notice>{look.failed}</Notice>}
      {query !== '' &&
        others &&
        (others.length === 0 ? (
          <p className="text-muted">{t.nobody}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {others.slice(0, 8).map((one) => (
              <li key={one.id}>
                <Button
                  look="plain"
                  onClick={() => {
                    setError(false);
                    stylesApi.of(one.id).then(
                      ({ brand_color, style, look: own }) =>
                        put({ brand_color, style, look: own }, t.copied(one.name)),
                      () => setError(true),
                    );
                  }}
                >
                  {one.name}
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
