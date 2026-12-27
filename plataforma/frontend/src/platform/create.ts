import {
  CreditCard,
  Filter,
  type LucideIcon,
  Megaphone,
  Newspaper,
  School,
  ShieldCheck,
  TicketPercent,
} from 'lucide-react';

import type { Admin, Permission } from './api';
import { finderTexts as t } from './finderTexts';

/** Lo que el equipo puede crear. Al llegar, la pantalla abre su formulario. */
export interface TeamCreation {
  path: string;
  label: string;
  icon: LucideIcon;
}
const all: (TeamCreation & { need: Permission[] })[] = [
  { path: '/prospectos', label: t.creates.lead, icon: Filter, need: ['leads'] },
  // La lista de clientes es del CRM y crear su aula es otro permiso: hacen falta los dos
  {
    path: '/clientes',
    label: t.creates.client,
    icon: School,
    need: ['leads', 'institutions.edit'],
  },
  { path: '/blog', label: t.creates.post, icon: Newspaper, need: ['site'] },
  { path: '/novedades', label: t.creates.news, icon: Megaphone, need: ['site'] },
  { path: '/planes', label: t.creates.plan, icon: CreditCard, need: ['plans'] },
  { path: '/cupones', label: t.creates.coupon, icon: TicketPercent, need: ['plans'] },
  { path: '/equipo', label: t.creates.person, icon: ShieldCheck, need: ['team'] },
];
export const teamCreates = ({ permissions }: Admin): TeamCreation[] =>
  all.filter(({ need }) => need.every((one) => permissions.includes(one)));
