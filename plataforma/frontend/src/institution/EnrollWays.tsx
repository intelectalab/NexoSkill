import { useState } from 'react';

import { asApiError, request } from '../http';
import { useSay } from '../template';
import { Check } from '../ui/Check';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';

type Way = 'SELF' | 'KEY';
interface WaysSetup {
  ways: Way[];
  /** Un curso nuevo nace abierto a que se matriculen solos. */
  self_first: boolean;
  /** Los cursos que siguen con una forma que ya no se permite. */
  using: { id: string; title: string; way: Way }[];
}
const load = (signal: AbortSignal) =>
  request<{ data: WaysSetup }>('GET', '/enroll-ways', { signal }).then(({ data }) => data);
const save = (body: Omit<WaysSetup, 'using'>) =>
  request<{ data: WaysSetup }>('PUT', '/enroll-ways', { body }).then(({ data }) => data);

const t = {
  title: 'Cómo entran los alumnos a los cursos',
  detail:
    'Lo que quites deja de ofrecerse en todos los cursos. Matricularlos tú y vender un curso se puede siempre que esté encendido «Ventas».',
  ways: {
    SELF: ['Matrícula libre', 'El alumno entra solo a los cursos que el docente deja abiertos.'],
    KEY: ['Con una clave', 'El alumno escribe una clave que le da su docente.'],
  } satisfies Record<Way, [string, string]>,
  first: 'Los cursos nuevos nacen con matrícula libre',
  using: 'Estos cursos siguen usándola. No cambian solos: ábrelos y decide.',
};

/** Una regla de la institución: el servidor rechaza lo que aquí se quita. */
export function EnrollWays() {
  const say = useSay();
  const [setup, error, setSetup] = useLoad(load, 'formas');
  const [problem, setProblem] = useState<string | null>(null);
  const send = (body: Omit<WaysSetup, 'using'>) => {
    setProblem(null);
    save(body).then(setSetup, (e: unknown) => setProblem(asApiError(e).message));
  };
  return (
    <section className="grid gap-3">
      <div className="grid gap-1">
        <h2 className="text-2xl font-bold">{say(t.title)}</h2>
        <p className="text-muted">{say(t.detail)}</p>
      </div>
      {problem && <Notice>{problem}</Notice>}
      <Loaded value={setup} error={error}>
        {({ ways, self_first, using }) => (
          <ul className="sheet divide-line divide-y">
            {(Object.keys(t.ways) as Way[]).map((way) => {
              const on = ways.includes(way);
              const still = using.filter((c) => c.way === way);
              return (
                <li key={way} className="grid gap-1 py-2">
                  <Check
                    checked={on}
                    onChange={() =>
                      send({
                        self_first,
                        ways: on ? ways.filter((w) => w !== way) : [...ways, way],
                      })
                    }
                  >
                    <span className="block font-semibold">{t.ways[way][0]}</span>
                    <span className="text-muted block">{say(t.ways[way][1])}</span>
                  </Check>
                  {way === 'SELF' && on && (
                    <div className="pl-9">
                      <Check
                        checked={self_first}
                        onChange={() => send({ ways, self_first: !self_first })}
                      >
                        {say(t.first)}
                      </Check>
                    </div>
                  )}
                  {still.length > 0 && (
                    <div className="pl-9">
                      <p className="text-warn font-semibold">{say(t.using)}</p>
                      <ul>
                        {still.map((c) => (
                          <li key={c.id}>
                            <Link to={`/cursos/${c.id}/ajustes`}>{c.title}</Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
    </section>
  );
}
