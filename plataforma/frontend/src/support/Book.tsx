import { ArrowLeft, Printer } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { plainDay } from '../dates';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { NameTag } from '../ui/NameTag';
import { Notice } from '../ui/Notice';
import { TextArea } from '../ui/TextArea';
import { useSubmit } from '../ui/useSubmit';
import type { Complaint, ComplaintInput } from './api';
import { Sheet } from './Sheet';
import { texts } from './texts';

const t = texts.book;
const blank: ComplaintInput = {
  kind: 'CLAIM',
  name: '',
  document: '',
  email: '',
  phone: '',
  address: '',
  guardian: '',
  service: '',
  amount: '',
  detail: '',
  request: '',
};

/** Escribir en el Libro de Reclamaciones. No pide cuenta. */
export function BookPage({
  owner,
  logo,
  about,
  home,
  send,
}: {
  owner: string;
  logo?: string | null | undefined;
  about: string;
  home: string;
  send: (sheet: ComplaintInput) => Promise<Complaint>;
}) {
  return (
    <main className="mx-auto grid min-h-dvh max-w-3xl content-start gap-6 px-4 py-6 sm:px-8 sm:py-10 print:block">
      <a
        href={home}
        className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold print:hidden"
      >
        <ArrowLeft aria-hidden="true" className="size-5" /> {t.back}
      </a>
      <div className="justify-self-start">
        <NameTag title={owner} logo={logo} />
      </div>
      <Book
        send={send}
        header={
          <header className="grid gap-2">
            <h1 className="text-3xl font-bold sm:text-4xl">{t.title}</h1>
            <p className="text-muted max-w-[60ch] text-lg">{about}</p>
          </header>
        }
      />
    </main>
  );
}

/** La hoja por llenar y, al enviarla, su constancia: entonces ya no hace falta la cabecera. */
export function Book({
  header,
  send,
  className = 'contents',
}: {
  header: ReactNode;
  send: (sheet: ComplaintInput) => Promise<Complaint>;
  className?: string;
}) {
  const [filed, setFiled] = useState<Complaint | null>(null);
  return (
    <>
      {!filed && header}
      <div className={className}>
        {filed ? <Receipt sheet={filed} /> : <Form send={send} onFiled={setFiled} />}
      </div>
    </>
  );
}

function Receipt({ sheet }: { sheet: Complaint }) {
  return (
    <section className="grid gap-5">
      <h1 role="status" className="text-3xl font-bold sm:text-4xl">
        {t.done(t.kinds[sheet.kind].toLowerCase())}{' '}
        <span className="whitespace-nowrap">{sheet.code}</span>
      </h1>
      <p className="text-lg">{t.until(plainDay(sheet.due_on))}</p>
      <div className="border-line bg-surface rounded-2xl border p-5">
        <Sheet complaint={sheet} />
      </div>
      <p className="text-muted print:hidden">{t.copy}</p>
      <Button className="justify-self-start print:hidden" onClick={() => window.print()}>
        <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
      </Button>
    </section>
  );
}

function Form({
  send,
  onFiled,
}: {
  send: (sheet: ComplaintInput) => Promise<Complaint>;
  onFiled: (sheet: Complaint) => void;
}) {
  const [sheet, setSheet] = useState(blank);
  const form = useSubmit(async () => {
    onFiled(await send(sheet));
    window.scrollTo(0, 0);
  });
  const bind = (field: Exclude<keyof ComplaintInput, 'kind'>) => ({
    value: sheet[field],
    onChange: (e: { target: { value: string } }) => setSheet({ ...sheet, [field]: e.target.value }),
    error: form.fields[field],
  });
  return (
    <form onSubmit={form.onSubmit} className="grid gap-8" noValidate>
      <fieldset className="grid gap-3">
        <legend className="mb-3 text-2xl font-bold">{t.kind}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(['CLAIM', 'GRIEVANCE'] as const).map((kind) => (
            <label
              key={kind}
              className="border-line bg-surface has-checked:border-brand flex items-start gap-3 rounded-2xl border-2 p-4"
            >
              <input
                type="radio"
                name="kind"
                checked={sheet.kind === kind}
                onChange={() => setSheet({ ...sheet, kind })}
                className="accent-brand mt-0.5 size-6 shrink-0"
              />
              <span className="grid gap-1">
                <b>{t.kinds[kind]}</b>
                <span className="text-muted">{t.kindAbout[kind]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="grid gap-5">
        <legend className="mb-3 text-2xl font-bold">{t.you}</legend>
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <Field label={t.name} autoComplete="name" maxLength={120} {...bind('name')} />
          <Field label={t.document} maxLength={20} {...bind('document')} />
          <Field
            label={t.email}
            hint={t.emailHint}
            type="email"
            autoComplete="email"
            maxLength={254}
            {...bind('email')}
          />
          <Field label={t.phone} type="tel" autoComplete="tel" maxLength={20} {...bind('phone')} />
        </div>
        <Field
          label={t.address}
          autoComplete="street-address"
          maxLength={200}
          {...bind('address')}
        />
        <Field label={t.guardian} maxLength={120} {...bind('guardian')} />
      </fieldset>
      <fieldset className="grid gap-5">
        <legend className="mb-3 text-2xl font-bold">{t.what}</legend>
        <div className="grid items-start gap-5 sm:grid-cols-[2fr_1fr]">
          <Field label={t.service} hint={t.serviceHint} maxLength={160} {...bind('service')} />
          <Field label={t.amount} inputMode="decimal" maxLength={10} {...bind('amount')} />
        </div>
        <TextArea label={t.detail} rows={6} maxLength={3000} {...bind('detail')} />
        <TextArea label={t.request} rows={3} maxLength={1000} {...bind('request')} />
      </fieldset>
      {form.message && <Notice>{form.message}</Notice>}
      <Button type="submit" className="justify-self-start" disabled={form.busy}>
        {t.send}
      </Button>
    </form>
  );
}
