import { Cancel } from '../ui/Cancel';
import { useState } from 'react';

import { ImportOutcome } from '../institution/people/ImportOutcome';
import { useMay } from '../permissions';
import { hrefOf } from '../router';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { companies, type Deal, type Enrolled, type OpenCompany, sales, type Worker } from './api';
import { texts as moduleTexts } from './moduleTexts';
import { PlanTable } from './PlanTable';
import { byHandHere, texts } from './texts';

const t = texts.company;

/** Inscribir a varios a la vez, con una lista o eligiendo a quienes la empresa ya inscribió. */
export function EnrollWorkers({
  company,
  deal,
  onSaved,
  onClose,
}: {
  company: OpenCompany;
  /** A qué se agregan; null: la empresa contrata algo más. */
  deal: Deal | null;
  onSaved: (next: OpenCompany) => void;
  onClose: () => void;
}) {
  const say = useSay();
  const mayCreate = useMay('people.manage');
  const [offers, error] = useLoad(sales.offers, 'offers');
  const bundles = offers?.bundles.filter((b) => b.ready) ?? [];
  const inside = new Set(deal?.workers.map((w) => w.id));
  const known: Worker[] = [
    ...new Map(company.deals.flatMap((d) => d.workers).map((w) => [w.id, w])).values(),
  ].filter((w) => !inside.has(w.id));
  const [file, setFile] = useState<File | null>(null);
  const [signed, setSigned] = useState(false);
  const [informed, setInformed] = useState(false);
  const [students, setStudents] = useState<string[]>([]);
  const [terms, setTerms] = useState({
    product_id: '',
    amount: '',
    due_on: '',
    method: '',
    reference: '',
  });
  const [whole, setWhole] = useState(false);
  const [catchUp, setCatchUp] = useState(false);
  const courses = (offers?.data ?? []).filter((c) => c.sells_to !== 'PEOPLE');
  const offered = courses.find((c) => c.id === terms.product_id)?.modules ?? null;
  const plan = whole ? null : offered;
  const [result, setResult] = useState<Enrolled | null>(null);
  const form = useSubmit(async () => {
    const who = { file, signed, students, informed };
    const bundle = bundles.some((b) => b.id === terms.product_id);
    const saved = deal
      ? await companies.add(company.id, deal.id, who, catchUp)
      : await companies.enroll(company.id, { ...terms, bundle, modules: plan !== null }, who);
    onSaved(saved.data);
    setResult(saved.result);
  });
  const change = (next: Partial<typeof terms>) => setTerms((now) => ({ ...now, ...next }));
  const problem = form.message ?? form.fields.deal ?? error;

  if (result)
    return (
      <Dialog title={t.enroll} onClose={onClose}>
        <ImportOutcome
          said={
            result.enrolled === 0 && deal === null && result.errors.length > 0
              ? t.nobody
              : t.enrolled(result.enrolled)
          }
          keys={result.keys}
          errors={result.errors}
          onClose={onClose}
        />
      </Dialog>
    );
  return (
    <Dialog title={deal ? t.addWorkers : t.enroll} onClose={onClose}>
      <form onSubmit={form.onSubmit} noValidate className="grid gap-4">
        {problem && <Notice>{problem}</Notice>}
        {deal ? (
          deal.charges === null && <p className="break-words">{t.addDetail(deal.title)}</p>
        ) : (
          <Select
            label={t.product}
            options={{
              '': say(texts.chooseProduct),
              ...Object.fromEntries(courses.map((c) => [c.id, c.title])),
              ...Object.fromEntries(bundles.map((b) => [b.id, texts.bundleName(b.title)])),
            }}
            value={terms.product_id}
            error={form.fields.product_id}
            onChange={(e) => change({ product_id: e.target.value })}
          />
        )}
        {!deal && offered && (
          <Select
            label={moduleTexts.register.how}
            options={moduleTexts.company.hows}
            value={whole ? 'whole' : 'modules'}
            onChange={(e) => setWhole(e.target.value === 'whole')}
          />
        )}
        {!deal && plan && (
          <div className="grid gap-2">
            <p className="font-semibold">{moduleTexts.company.each}</p>
            <PlanTable
              parts={plan.by_date ?? plan.calendar}
              total={plan.total}
              advance={plan.may_advance}
            />
            <p className="text-muted">{moduleTexts.company.oneCharge}</p>
          </div>
        )}
        {deal?.charges && (
          <Select
            label={moduleTexts.company.joins}
            options={moduleTexts.company.join}
            value={catchUp ? 'catchUp' : 'now'}
            onChange={(e) => setCatchUp(e.target.value === 'catchUp')}
          />
        )}
        {known.length > 0 && (
          <fieldset className="grid gap-1">
            <legend className="font-semibold">{t.known}</legend>
            {known.length > 1 && (
              <Check
                checked={students.length === known.length}
                onChange={(e) => setStudents(e.target.checked ? known.map((w) => w.id) : [])}
              >
                {t.all}
              </Check>
            )}
            <div className="border-line max-h-56 overflow-y-auto rounded-xl border px-4 py-2">
              {known.map((w) => (
                <Check
                  key={w.id}
                  checked={students.includes(w.id)}
                  onChange={(e) =>
                    setStudents((now) =>
                      e.target.checked ? [...now, w.id] : now.filter((id) => id !== w.id),
                    )
                  }
                >
                  {w.first_name} {w.last_name}
                </Check>
              ))}
            </div>
          </fieldset>
        )}
        <Field
          label={t.file}
          type="file"
          accept=".xlsx,.csv"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          error={form.fields.file}
          className="py-2.5"
        />
        <p className="text-muted">{mayCreate ? t.fileHint : t.fileOnlyKnown}</p>
        {mayCreate && (
          <a
            href={hrefOf('/api/v1/people/import/template?places=0')}
            download
            className="inline-flex min-h-11 items-center justify-self-start font-semibold underline"
          >
            {t.template}
          </a>
        )}
        {file && (
          <Check
            checked={signed}
            onChange={(e) => setSigned(e.target.checked)}
            error={form.fields.signed}
          >
            {t.signed}
          </Check>
        )}
        <Check checked={informed} onChange={(e) => setInformed(e.target.checked)}>
          {t.informed}
        </Check>
        {!deal && !plan && (
          <>
            <Field
              label={t.amount}
              inputMode="decimal"
              value={terms.amount}
              maxLength={10}
              error={form.fields.amount}
              onChange={(e) => change({ amount: e.target.value })}
            />
            <Select
              label={t.when}
              options={{ '': t.notYet, ...byHandHere() }}
              value={terms.method}
              error={form.fields.method}
              onChange={(e) => change({ method: e.target.value })}
            />
            {terms.method === '' ? (
              <Field
                label={t.dueOn}
                type="date"
                value={terms.due_on}
                error={form.fields.due_on}
                onChange={(e) => change({ due_on: e.target.value })}
              />
            ) : (
              <Field
                label={texts.reference}
                value={terms.reference}
                maxLength={40}
                autoComplete="off"
                error={form.fields.reference}
                onChange={(e) => change({ reference: e.target.value })}
              />
            )}
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {form.busy ? t.working : t.submit}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
