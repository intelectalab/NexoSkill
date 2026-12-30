import { useState } from 'react';

import { asApiError } from '../http';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { allSites, siteNames } from '../ui/text/sites';
import { type InstitutionStyle, stylesApi } from './stylesApi';

const t = {
  title: 'Sitios que puede incrustar',
  detail:
    'Lo que sus docentes pueden mostrar dentro de un texto. Al quitar uno, lo que ya pusieron queda como un enlace. Se guarda al marcar.',
};

/** Qué sitios de fuera se ven dentro de los textos de una institución. */
export function EmbedSites({
  of,
  onSaved,
}: {
  of: InstitutionStyle;
  onSaved: (next: InstitutionStyle) => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const sites = of.embed_sites ?? [];
  return (
    <section className="border-box-line bg-box grid gap-3 rounded-2xl border p-5">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p className="text-muted">{t.detail}</p>
      {problem && <Notice>{problem}</Notice>}
      <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
        {allSites.map((site) => (
          <li key={site}>
            <Check
              checked={sites.includes(site)}
              onChange={(e) => {
                setProblem(null);
                const next = e.target.checked ? [...sites, site] : sites.filter((s) => s !== site);
                stylesApi
                  .embed(of.id, next)
                  .then(onSaved, (error: unknown) => setProblem(asApiError(error).message));
              }}
            >
              {siteNames[site]}
            </Check>
          </li>
        ))}
      </ul>
    </section>
  );
}
