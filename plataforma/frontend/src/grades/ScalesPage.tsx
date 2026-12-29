import { Cancel } from '../ui/Cancel';
import { Plus } from 'lucide-react';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { useState } from 'react';

import { numberOrEmpty, removeAt, replaceAt } from '../questions/kinds/define';
import { Rows } from '../questions/kinds/rows';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Scale, type Scales, scales } from './api';
import { SubstituteRule } from './SubstituteRule';
import { texts } from './texts';

const t = texts.scales;

export function ScalesPage() {
  const [data, error, setData] = useLoad((signal) => scales.get(signal), 'scales');
  const [open, setOpen] = useState<'create' | Scale | null>(null);

  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <PageTitle>{t.title}</PageTitle>
        <PageNote>{t.detail}</PageNote>
      </header>
      {error && <Notice>{error}</Notice>}
      {data === null ? (
        !error && <p role="status">{texts.loading}</p>
      ) : (
        <>
          <ul className="sheet divide-line divide-y">
            {data.scales.map((s) => (
              <Row key={s.id} scale={s} onChange={setData} onArchive={() => setOpen(s)} />
            ))}
          </ul>
          <Button look="plain" className="justify-self-start" onClick={() => setOpen('create')}>
            <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {t.create}
          </Button>
          <section className="border-line grid max-w-2xl gap-4 border-t pt-6">
            <h2 className="text-2xl font-bold">{t.substitute}</h2>
            <SubstituteRule data={data} onSaved={setData} />
          </section>
        </>
      )}
      {open === 'create' && (
        <CreateScale
          onSaved={(next) => {
            setData(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open !== null && open !== 'create' && (
        <Confirm
          title={t.archiveTitle(open.name)}
          detail={t.archiveDetail}
          action={t.archive}
          onConfirm={async () => setData(await scales.archive(open.id))}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

function Row({
  scale: s,
  onChange,
  onArchive,
}: {
  scale: Scale;
  onChange: (next: Scales) => void;
  onArchive: () => void;
}) {
  const use = useSubmit(async () => onChange(await scales.makeDefault(s.id)));
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0">
        <p className="text-xl font-bold break-words">{s.name}</p>
        <p className="text-muted">
          {s.kind === 'POINTS'
            ? t.points(s.max ?? 0)
            : [...s.bands]
                .sort((a, b) => b.from - a.from)
                .map((b) => b.label)
                .join(' · ')}{' '}
          · {t.pass(s.pass)}
        </p>
        {s.default && <p className="text-ok font-semibold">{t.current}</p>}
        {use.message && <Notice>{use.message}</Notice>}
      </div>
      {!s.default && (
        <div className="flex flex-wrap gap-2">
          <Button
            look="plain"
            onClick={use.run}
            disabled={use.busy}
            aria-label={`${t.use}: ${s.name}`}
          >
            {t.use}
          </Button>
          <Button look="plain" onClick={onArchive} aria-label={`${t.archive}: ${s.name}`}>
            {t.archive}
          </Button>
        </div>
      )}
    </li>
  );
}

function CreateScale({
  onSaved,
  onClose,
}: {
  onSaved: (next: Scales) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Scale['kind']>('POINTS');
  const [max, setMax] = useState<number | ''>(20);
  const [decimals, setDecimals] = useState('1');
  const [bands, setBands] = useState<{ label: string; from: number | '' }[]>([
    { label: 'AD', from: 90 },
    { label: 'A', from: 70 },
    { label: 'B', from: 50 },
    { label: 'C', from: 0 },
  ]);
  const [pass, setPass] = useState('');
  const letters = kind === 'LETTERS';
  const form = useSubmit(async () => {
    onSaved(
      await scales.create({
        name,
        kind,
        pass,
        ...(letters ? { bands } : { max, decimals: Number(decimals) }),
      }),
    );
  });
  return (
    <Dialog title={t.create} onClose={onClose}>
      <form onSubmit={form.onSubmit} className="grid gap-5" noValidate>
        {form.message && <Notice>{form.message}</Notice>}
        <Field
          label={t.name}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          error={form.fields.name}
          autoFocus
        />
        <Select
          label={t.kind}
          options={t.kinds}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Scale['kind']);
            setPass('');
          }}
        />
        {letters ? (
          <Rows
            label={t.letters}
            error={form.fields.bands}
            count={bands.length}
            min={2}
            max={8}
            add={t.addLetter}
            onAdd={() => setBands([...bands, { label: '', from: '' }])}
            onRemove={(i) => setBands(removeAt(bands, i))}
          >
            {(i) => {
              const band = bands[i] ?? { label: '', from: '' as const };
              return (
                <div className="grid grid-cols-2 items-start gap-3">
                  <Field
                    label={t.letter(i + 1)}
                    maxLength={8}
                    value={band.label}
                    onChange={(e) =>
                      setBands(replaceAt(bands, i, { ...band, label: e.target.value }))
                    }
                    error={form.fields[`bands.${String(i)}.label`]}
                  />
                  <Field
                    label={t.from}
                    type="number"
                    min={0}
                    max={99}
                    value={band.from}
                    onChange={(e) =>
                      setBands(
                        replaceAt(bands, i, { ...band, from: numberOrEmpty(e.target.value) }),
                      )
                    }
                    error={form.fields[`bands.${String(i)}.from`]}
                  />
                </div>
              );
            }}
          </Rows>
        ) : (
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Field
              label={t.max}
              type="number"
              min={1}
              max={1000}
              value={max}
              onChange={(e) => setMax(numberOrEmpty(e.target.value))}
              error={form.fields.max}
            />
            <Select
              label={t.decimals}
              options={{ 0: '0', 1: '1', 2: '2' }}
              value={decimals}
              onChange={(e) => setDecimals(e.target.value)}
            />
          </div>
        )}
        {letters ? (
          <Select
            label={t.passWith}
            options={{
              '': texts.work.choose,
              ...Object.fromEntries(
                bands.filter((b) => b.label.trim() !== '').map((b) => [b.label.trim(), b.label]),
              ),
            }}
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            error={form.fields.pass}
          />
        ) : (
          <Field
            label={t.passWith}
            inputMode="decimal"
            maxLength={10}
            value={pass}
            onChange={(e) => setPass(e.target.value)}
            error={form.fields.pass}
          />
        )}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={form.busy}>
            {texts.save}
          </Button>
          <Cancel onClose={onClose}>{texts.cancel}</Cancel>
        </div>
      </form>
    </Dialog>
  );
}
