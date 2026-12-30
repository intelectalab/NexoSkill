import { useContext, useState } from 'react';

import { hrefOf } from '../../router';
import { TemplateContext } from '../../template';
import { Button } from '../../ui/Button';
import { download } from '../../ui/csv';
import { Dialog } from '../../ui/Dialog';
import { Notice } from '../../ui/Notice';
import { WithFormulas } from '../../ui/RichText';
import { useSubmit } from '../../ui/useSubmit';
import type { Bank, ExportFormat } from '../api';
import { kinds } from '../kinds';
import { takeAll } from '../takeOut';
import { texts } from '../texts';
import { examples } from './examples';

const t = texts.import.guide;
const sources = texts.import.sources;
type Source = keyof typeof sources;
const card = 'border-line bg-surface grid content-start gap-4 rounded-2xl border p-5';

export function Guide({
  bank,
  onWrite,
  onUpload,
}: {
  bank: Bank;
  onWrite: () => void;
  onUpload: () => void;
}) {
  const { ai = false } = useContext(TemplateContext);
  const [from, setFrom] = useState<Source | null>(null);
  const ways = [
    { ...t.moodle, go: () => setFrom('moodle') },
    { ...t.paper, go: onUpload, write: onWrite },
    { ...t.many, go: onUpload },
  ];
  return (
    <div className="grid gap-5">
      <section className={card}>
        <h2 className="text-xl font-bold">{t.choose}</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {ways.map((way) => (
            <div
              key={way.title}
              className="border-line grid grid-rows-[auto_auto_1fr_auto] justify-items-start gap-3 rounded-xl border p-4"
            >
              <span className="bg-chip text-brand-ink rounded-full px-2.5 py-0.5 text-[0.9375rem] font-semibold">
                {way.tag}
              </span>
              <h3 className="text-lg font-bold">{way.title}</h3>
              <p>
                <WithFormulas text={way.text} />
              </p>
              <div className="flex flex-wrap gap-3 self-end">
                <Button onClick={way.go}>{way.action}</Button>
                {'write' in way && (
                  <Button look="plain" onClick={way.write}>
                    {t.paper.write}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-xl font-bold">{t.easy}</h2>
        <div className="grid gap-5 lg:grid-cols-2">
          <pre className="border-line rounded-xl border p-4 font-mono text-[0.9375rem] whitespace-pre-wrap">
            {t.sample}
          </pre>
          <ol className="grid list-decimal content-around gap-2 pl-6">
            {t.rules.map((rule) => (
              <li key={rule}>
                <WithFormulas text={rule.replace('\\*', '*')} />
              </li>
            ))}
          </ol>
        </div>
        <p className="text-muted">
          <WithFormulas text={t.word} />
        </p>
        <p className="text-muted">
          <WithFormulas text={t.letters} />
        </p>
        <a
          href={hrefOf('/api/v1/questions/import/template?format=docx')}
          download
          className="border-line hover:bg-soft rounded-button flex min-h-12 items-center justify-self-start border-2 px-6 font-semibold no-underline"
        >
          {t.wordTemplate}
        </a>
      </section>

      <section className={card}>
        <h2 className="text-xl font-bold">{t.other}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(sources) as Source[])
            .filter((key) => ai || key !== 'paper')
            .map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setFrom(key)}
                className="border-line hover:border-brand-ink grid min-h-14 gap-0.5 rounded-xl border p-4 text-left"
              >
                <strong>{sources[key].name}</strong>
                <span className="text-muted">{sources[key].detail}</span>
              </button>
            ))}
        </div>
      </section>

      <Exports bank={bank.id} closed={bank.can_export === false} />

      {from !== null && (
        <Dialog title={t.from(sources[from].name)} onClose={() => setFrom(null)}>
          <div className="grid gap-5">
            {sources[from].steps.length > 0 && (
              <ol className="grid list-decimal gap-2 pl-6">
                {sources[from].steps.map((step) => (
                  <li key={step}>
                    <WithFormulas text={step} />
                  </li>
                ))}
              </ol>
            )}
            <p className={sources[from].steps.length > 0 ? 'text-muted' : ''}>
              {sources[from].text}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {from === 'excel' ? (
                <a
                  href={hrefOf('/api/v1/questions/import/template')}
                  download
                  className="border-line hover:bg-soft rounded-button flex min-h-12 items-center border-2 px-6 font-semibold no-underline"
                >
                  {t.template}
                </a>
              ) : from === 'paper' ? null : (
                <Button
                  look="plain"
                  onClick={() =>
                    download(texts.import.templateFile, `\uFEFF${examples[1] ?? ''}`, 'text/plain')
                  }
                >
                  {t.template}
                </Button>
              )}
              <Button
                onClick={() => {
                  setFrom(null);
                  onUpload();
                }}
              >
                {t.upload}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Lo que entra también puede salir. */
function Exports({ bank, closed }: { bank: string; /** Su plan no lo trae. */ closed: boolean }) {
  const [done, setDone] = useState<Awaited<ReturnType<typeof takeAll>> | null>(null);
  const take = async (format: ExportFormat) => {
    setDone(null);
    setDone(await takeAll(bank, format));
  };
  const json = useSubmit(() => take('json'));
  const xml = useSubmit(() => take('xml'));
  const xlsx = useSubmit(() => take('xlsx'));
  const aiken = useSubmit(() => take('aiken'));
  const busy = json.busy || xml.busy || xlsx.busy || aiken.busy;
  const left = Object.entries(done?.left_out ?? {});
  const problem = json.message ?? xml.message ?? xlsx.message ?? aiken.message;
  return (
    <section className={card}>
      <h2 className="text-xl font-bold">{t.exports}</h2>
      <p>{closed ? texts.export.notInPlan : t.exportsDetail}</p>
      <div className="flex flex-wrap gap-3">
        <Button look="plain" disabled={busy || closed} onClick={json.run}>
          {t.json}
        </Button>
        <Button look="plain" disabled={busy || closed} onClick={xml.run}>
          {t.xml}
        </Button>
        <Button look="plain" disabled={busy || closed} onClick={xlsx.run}>
          {t.xlsx}
        </Button>
        <Button look="plain" disabled={busy || closed} onClick={aiken.run}>
          {t.aiken}
        </Button>
      </div>
      <div role="status" className="empty:hidden">
        {done && <p>{t.exported(done.count, done.files)}</p>}
        {left.length > 0 && (
          <p className="text-warn">
            {t.leftOut(left.map(([k, n]) => `${kinds[k]?.name ?? k} (${String(n)})`).join(', '))}
          </p>
        )}
      </div>
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}
