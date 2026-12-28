import { useContext, useState } from 'react';

import { PageTitle } from '../ui/PageTitle';
import { asApiError } from '../http';
import { small } from '../panel/parts';
import { TemplateContext } from '../template';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type AutomaticMail, mails } from './mailsApi';
import { texts as t } from './mailsTexts';
import { Reminders } from './Reminders';

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Los correos que salen solos: su texto, y cuáles van apagados. */
export function Mails() {
  const [all, error, setAll] = useLoad((signal) => mails.list(signal), 'mails');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<{ what: 'see' | 'edit'; mail: AutomaticMail } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = async (mail: AutomaticMail) => {
    setBusy(true);
    setProblem(null);
    try {
      setAll(await mails.turn(mail.kind, !mail.on));
    } catch (e) {
      setProblem(asApiError(e).message);
    }
    setBusy(false);
  };
  return (
    <section className="grid gap-6">
      <header className="grid gap-1">
        <PageTitle>{t.title}</PageTitle>
        <p className="text-muted text-lg">{t.detail}</p>
      </header>
      <Loaded value={all} error={error}>
        {(list) => {
          const shown = list.filter((m) =>
            plain(`${m.name} ${m.when} ${m.subject}`).includes(plain(search.trim())),
          );
          return (
            <>
              <div className="flex flex-wrap items-end gap-3 md:justify-end">
                <div className="min-w-0 flex-1 basis-56 md:max-w-xs">
                  <Field
                    label={t.search}
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Button
                  look="plain"
                  onClick={() =>
                    download(
                      t.file,
                      csv([
                        Object.values(t.columns),
                        ...list.map((m) => [
                          m.name,
                          m.when,
                          m.subject,
                          m.on ? t.on : t.off,
                          m.body,
                        ]),
                      ]),
                    )
                  }
                >
                  {t.excel}
                </Button>
              </div>
              {problem && <Notice>{problem}</Notice>}
              {shown.length === 0 ? (
                <p role="status">{t.none}</p>
              ) : (
                <table className="w-full max-md:block">
                  <thead className="max-md:sr-only">
                    <tr className="text-muted text-left text-[15px]">
                      {[t.columns.name, t.columns.subject, t.columns.state].map((name) => (
                        <th key={name} scope="col" className="pr-4 pb-2 font-medium">
                          {name}
                        </th>
                      ))}
                      <th>
                        <span className="sr-only">{t.edit}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="max-md:grid">
                    {shown.map((m) => (
                      <One
                        key={m.kind}
                        mail={m}
                        busy={busy}
                        onOpen={(what) => setOpen({ what, mail: m })}
                        onTurn={() => void turn(m)}
                      />
                    ))}
                  </tbody>
                </table>
              )}
              <p className="text-muted">{t.note}</p>
            </>
          );
        }}
      </Loaded>
      <Reminders />
      {open?.what === 'see' && <Preview mail={open.mail} onClose={() => setOpen(null)} />}
      {open?.what === 'edit' && (
        <Edit
          mail={open.mail}
          onSaved={(next) => {
            setAll(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

function One({
  mail: m,
  busy,
  onOpen,
  onTurn,
}: {
  mail: AutomaticMail;
  busy: boolean;
  onOpen: (what: 'see' | 'edit') => void;
  onTurn: () => void;
}) {
  const cell = 'border-line border-t py-3 pr-4 text-left align-middle';
  return (
    <tr className="max-md:border-line max-md:grid max-md:justify-items-start max-md:border-t max-md:py-3 max-md:[&>*]:border-0 max-md:[&>*]:py-0.5">
      <th scope="row" className={`${cell} font-normal`}>
        <b className="font-bold">{m.name}</b>
        <span className="text-muted block text-[15px]">{m.when}</span>
      </th>
      <td className={`${cell} break-words`}>{m.subject}</td>
      <td className={cell}>
        <span
          className={`rounded-md px-2 py-1 text-[15px] font-semibold ${m.on ? 'bg-ok-soft text-ok' : 'bg-soft text-muted'}`}
        >
          {m.on ? t.on : t.off}
        </span>
      </td>
      <td className={`${cell} pr-0`}>
        <span className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={small}
            aria-label={`${t.see}: ${m.name}`}
            onClick={() => onOpen('see')}
          >
            {t.see}
          </button>
          <button
            type="button"
            className={small}
            aria-label={`${t.edit}: ${m.name}`}
            onClick={() => onOpen('edit')}
          >
            {t.edit}
          </button>
          {m.can_stop ? (
            <button
              type="button"
              className={small}
              disabled={busy}
              aria-label={`${m.on ? t.pause : t.start}: ${m.name}`}
              onClick={onTurn}
            >
              {m.on ? t.pause : t.start}
            </button>
          ) : (
            <span className="text-muted text-[15px]">{t.always}</span>
          )}
        </span>
      </td>
    </tr>
  );
}

function Edit({
  mail,
  onSaved,
  onClose,
}: {
  mail: AutomaticMail;
  onSaved: (next: AutomaticMail[]) => void;
  onClose: () => void;
}) {
  const f = t.form;
  const [subject, setSubject] = useState(mail.subject);
  const [body, setBody] = useState(mail.body);
  const form = useSubmit(async () => onSaved(await mails.write(mail.kind, { subject, body })));
  const changed = subject !== mail.usual.subject || body !== mail.usual.body;
  return (
    <Dialog title={f.title(mail.name)} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={f.subject}
          maxLength={120}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          error={form.fields.subject}
        />
        <TextArea
          label={f.body}
          rows={6}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          error={form.fields.body}
        />
        <p className="text-muted">
          {f.use(mail.variables)} {f.greeting}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {f.save}
          </Button>
          <Button look="plain" onClick={onClose}>
            {f.cancel}
          </Button>
          {changed && (
            <button
              type="button"
              className={small}
              onClick={() => {
                setSubject(mail.usual.subject);
                setBody(mail.usual.body);
              }}
            >
              {f.usual}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** Con datos de muestra. */
function Preview({ mail, onClose }: { mail: AutomaticMail; onClose: () => void }) {
  const { place } = useContext(TemplateContext);
  const p = t.preview;
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (whole, key: string) =>
      key === 'institucion' ? (place?.name ?? whole) : (t.sample[key] ?? whole),
    );
  return (
    <Dialog title={p.title} onClose={onClose}>
      <div className="grid gap-4">
        <p className="text-muted">{p.to}</p>
        <div className="border-line border-t-brand grid gap-3 rounded-xl border border-t-8 p-5">
          <p className="font-bold">{place?.name}</p>
          <p>{p.hello}</p>
          <p className="text-2xl leading-tight font-bold break-words">{fill(mail.subject)}</p>
          <p className="break-words whitespace-pre-line">{fill(mail.body)}</p>
          <p className="bg-brand text-on-brand justify-self-start rounded-full px-5 py-2.5 font-bold">
            {mail.can_stop ? p.button : p.password}
          </p>
        </div>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {p.close}
        </Button>
      </div>
    </Dialog>
  );
}
