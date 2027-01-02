import { Cancel } from '../ui/Cancel';
import { useEffect, useState } from 'react';

import { PageNote, PageTitle } from '../ui/PageTitle';
import { asApiError } from '../http';
import { small } from '../panel/parts';
import { hrefOf } from '../router';
import { Button } from '../ui/Button';
import { csv, download } from '../ui/csv';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { staffTools, TextToolsContext } from '../ui/text/upload';
import { TextEditor } from '../ui/TextEditor';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { AttendanceNews } from './AttendanceNews';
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
        <PageNote>{t.detail}</PageNote>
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
                    <tr className="text-muted text-left text-[0.9375rem]">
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
      <AttendanceNews />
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
        <span className="text-muted block text-[0.9375rem]">{m.when}</span>
      </th>
      <td className={`${cell} break-words`}>{m.subject}</td>
      <td className={cell}>
        <span
          className={`rounded-md px-2 py-1 text-[0.9375rem] font-semibold ${m.on ? 'bg-ok-soft text-ok' : 'bg-soft text-muted'}`}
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
            <span className="text-muted text-[0.9375rem]">{t.always}</span>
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
  const [asked, setAsked] = useState<string | null>(null);
  const test = useSubmit(async () => {
    const { email } = await mails.test(mail.kind, { subject, body });
    setAsked(t.test.sent(email));
  });
  const changed = subject !== mail.usual.subject || body !== mail.usual.body;
  const fields = { ...test.fields, ...form.fields };
  const problem = form.message ?? test.message;
  return (
    <Dialog title={f.title(mail.name)} size="full" onClose={onClose}>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <form onSubmit={form.onSubmit} className="grid min-w-0 gap-5" noValidate>
          {problem && <Notice>{problem}</Notice>}
          <Field
            label={f.subject}
            maxLength={120}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            error={fields.subject}
          />
          <TextToolsContext value={staffTools}>
            <TextEditor
              label={f.body}
              size="mail"
              rows={6}
              maxLength={2000}
              variables={mail.variables}
              value={body}
              onChange={setBody}
              error={fields.body}
            />
          </TextToolsContext>
          <p className="text-muted">
            {f.use(mail.variables)} {f.greeting}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={form.busy}>
              {f.save}
            </Button>
            <Button look="plain" disabled={test.busy} onClick={test.run}>
              {t.test.send}
            </Button>
            <Cancel onClose={onClose}>{f.cancel}</Cancel>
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
          <p role="status" className={asked && !test.busy ? 'text-ok font-semibold' : 'sr-only'}>
            {asked}
          </p>
        </form>
        <Sample kind={mail.kind} subject={subject} body={body} />
      </div>
    </Dialog>
  );
}

function Preview({ mail, onClose }: { mail: AutomaticMail; onClose: () => void }) {
  return (
    <Dialog title={mail.name} wide onClose={onClose}>
      <Sample kind={mail.kind} subject={mail.subject} body={mail.body} />
    </Dialog>
  );
}

/** El correo de verdad, armado por el servidor con datos de muestra. En un marco: su aspecto no se mezcla con el de la página. */
function Sample({ kind, subject, body }: { kind: string; subject: string; body: string }) {
  const p = t.preview;
  // Se pide cuando deja de escribir
  const [asked, setAsked] = useState({ subject, body });
  useEffect(() => {
    const timer = setTimeout(() => setAsked({ subject, body }), 500);
    return () => clearTimeout(timer);
  }, [subject, body]);
  const [shown, error] = useLoad(
    (signal) => mails.preview(kind, asked, signal),
    JSON.stringify([kind, asked]),
  );
  const [last, setLast] = useState(shown);
  if (shown !== null && shown !== last) setLast(shown);
  return (
    <section aria-label={p.title} className="grid min-w-0 gap-2">
      <h3 className="text-lg font-bold">{p.title}</h3>
      <p className="text-muted">{p.detail}</p>
      {error && <Notice>{error}</Notice>}
      {last === null ? (
        !error && <p role="status">{p.loading}</p>
      ) : (
        <>
          <p className="break-words">
            <b>{p.subject}</b> {last.subject}
          </p>
          <iframe
            title={p.title}
            // Sin programas ni enlaces que se lleven la página
            sandbox="allow-same-origin"
            srcDoc={last.html.replaceAll(last.home, location.origin + hrefOf(''))}
            className="border-line h-[32rem] w-full rounded-xl border"
          />
        </>
      )}
    </section>
  );
}
