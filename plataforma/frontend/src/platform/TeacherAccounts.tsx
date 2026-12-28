import { Empty } from '../ui/Empty';
import { day } from '../dates';
import { PageTitle } from '../ui/PageTitle';
import { Tag } from '../participation/common';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { plansApi, type TeacherAccount } from './plansApi';
import { plansTexts } from './plansTexts';

const t = plansTexts.teachers;
type Step = keyof typeof t.steps;
const STEPS = Object.keys(t.steps) as Step[];
const reached = (one: TeacherAccount, step: Step) => step === 'all' || Boolean(one[step]);

/** Los docentes que abrieron su cuenta por su lado, y hasta dónde llega cada uno. */
export function TeacherAccounts() {
  const [data, error] = useLoad(plansApi.teachers, 'teachers');
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-7">
      <header className="grid gap-1">
        <PageTitle>{t.heading}</PageTitle>
        <p className="text-muted">{t.about}</p>
      </header>
      <Loaded value={data} error={error}>
        {(all) =>
          all.length === 0 ? (
            <Empty>{t.none}</Empty>
          ) : (
            <>
              <section className="grid max-w-3xl gap-3">
                <h2 className="text-2xl font-bold">{t.funnel}</h2>
                <ol className="grid gap-3">
                  {STEPS.map((step) => {
                    const n = all.filter((one) => reached(one, step)).length;
                    return (
                      <li key={step} className="grid gap-1">
                        <span className="flex justify-between gap-4">
                          <span>{t.steps[step]}</span>
                          <strong className="tabular-nums">{n}</strong>
                        </span>
                        <span
                          aria-hidden="true"
                          className="bg-line block h-2.5 overflow-hidden rounded-full"
                        >
                          <span
                            className="bg-brand block h-full"
                            style={{ width: `${String((100 * n) / all.length)}%` }}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
              <ul className="sheet divide-line divide-y">
                {all.map((one) => (
                  <li key={one.id} className="grid gap-1.5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
                      <Link
                        to={`/uso/${one.id}`}
                        className="text-brand-ink text-lg font-semibold break-words underline"
                      >
                        {one.name}
                      </Link>
                      <Tag>{t.one[STEPS.findLast((step) => reached(one, step)) ?? 'all']}</Tag>
                    </div>
                    <p className="text-muted flex flex-wrap gap-x-5">
                      <span>{t.since(day(one.created_at))}</span>
                      <span>{t.answers(one.answers)}</span>
                    </p>
                    {one.bought && <p className="break-words">{t.thanks(one.bought)}</p>}
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </Loaded>
    </section>
  );
}
