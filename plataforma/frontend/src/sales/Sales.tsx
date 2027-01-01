import type { ReactNode } from 'react';

import { institutionLeads } from '../leads/api';
import { Leads } from '../leads/Leads';
import { PageTitle } from '../ui/PageTitle';
import { Companies } from './Companies';
import { Dues } from './Dues';
import { Monthly } from './Monthly';
import { Orders } from './Orders';
import { Plans } from './Plans';
import { Prices } from './Prices';
import { Bundles, Coupons } from './Products';

/** `people`: dónde está la ficha de cada persona. */
const parts: Record<string, (props: { people: string }) => ReactNode> = {
  cuotas: Dues,
  mensualidades: Monthly,
  precios: Prices,
  paquetes: Bundles,
  planes: Plans,
  cupones: Coupons,
  empresas: Companies,
  prospectos: () => <Leads api={institutionLeads} whose="institution" title={null} />,
};

/** Cada parte es una entrada del menú: el título es el de esa entrada. */
export function Sales({
  part,
  title,
  people,
}: {
  part: string | undefined;
  title: string;
  people: string;
}) {
  const Page = parts[part ?? ''] ?? Orders;
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageTitle>{title}</PageTitle>
      <Page people={people} />
    </section>
  );
}
