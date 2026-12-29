import {
  Activity,
  CalendarClock,
  HeartPulse,
  CircleDollarSign,
  CreditCard,
  FileWarning,
  Filter,
  Gauge,
  Globe,
  GraduationCap,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  type LucideIcon,
  MessageCircle,
  Newspaper,
  Package,
  School,
  ScrollText,
  ShieldCheck,
  Sparkles,
  SquareCheckBig,
  TicketPercent,
  Users,
  Megaphone,
} from 'lucide-react';

import { texts as leads } from '../leads/texts';
import { texts as support } from '../support/texts';
import type { Admin, Permission } from './api';
import { clientsTexts } from './clientsTexts';
import { creditTexts } from './creditTexts';
import { offersTexts } from './offersTexts';
import { plansTexts } from './plansTexts';
import { texts } from './texts';

export type Group = 'crm' | 'money' | 'site' | 'product' | 'platform';
export const groups: Record<Group, [name: string, icon: LucideIcon]> = {
  crm: ['Clientes y ventas', Users],
  money: ['Atención y cobros', CircleDollarSign],
  site: ['Sitio web', Globe],
  product: ['Producto', Package],
  platform: ['Plataforma', Activity],
};
export interface Page {
  path: string;
  name: string;
  icon: LucideIcon;
  group?: Group;
  /** Basta con uno. Sin ninguno, la ve todo el equipo. */
  needs: Permission[];
}

const pages: Page[] = [
  { path: '/', name: clientsTexts.panel.title, icon: LayoutDashboard, needs: [] },
  { path: '/prospectos', name: leads.crm, icon: Filter, group: 'crm', needs: ['leads'] },
  {
    path: '/clientes',
    name: clientsTexts.list.title,
    icon: Users,
    group: 'crm',
    needs: ['leads'],
  },
  {
    path: '/tareas',
    name: clientsTexts.tasks.menu,
    icon: SquareCheckBig,
    group: 'crm',
    needs: ['leads'],
  },
  {
    path: '/renovaciones',
    name: clientsTexts.renewals.title,
    icon: CalendarClock,
    group: 'crm',
    needs: ['leads'],
  },
  {
    path: '/instituciones',
    name: texts.list.title,
    icon: School,
    group: 'crm',
    needs: ['institutions.view'],
  },
  {
    path: '/docentes',
    name: plansTexts.teachers.title,
    icon: GraduationCap,
    group: 'crm',
    needs: ['institutions.view', 'billing', 'plans'],
  },
  {
    path: '/cobros',
    name: plansTexts.money.title,
    icon: Landmark,
    group: 'money',
    needs: ['billing'],
  },
  {
    path: '/creditos-ia',
    name: creditTexts.title,
    icon: Sparkles,
    group: 'money',
    needs: ['plans', 'billing'],
  },
  {
    path: '/uso',
    name: plansTexts.use.title,
    icon: Gauge,
    group: 'money',
    needs: ['institutions.view', 'billing', 'plans'],
  },
  {
    path: '/soporte',
    name: support.desk.title,
    icon: MessageCircle,
    group: 'money',
    needs: ['support'],
  },
  {
    path: '/reclamaciones',
    name: support.complaints.title,
    icon: FileWarning,
    group: 'money',
    needs: ['complaints'],
  },
  { path: '/portada', name: texts.landing.title, icon: Globe, group: 'site', needs: ['site'] },
  { path: '/blog', name: texts.blog.title, icon: Newspaper, group: 'site', needs: ['site'] },
  {
    path: '/ayuda',
    name: texts.help.title,
    icon: LifeBuoy,
    group: 'site',
    needs: ['help'],
  },
  {
    path: '/novedades',
    name: offersTexts.news.title,
    icon: Megaphone,
    group: 'site',
    needs: ['site'],
  },
  {
    path: '/planes',
    name: plansTexts.plans.title,
    icon: CreditCard,
    group: 'product',
    needs: ['plans', 'billing'],
  },
  {
    path: '/cupones',
    name: offersTexts.coupons.title,
    icon: TicketPercent,
    group: 'product',
    needs: ['plans', 'billing'],
  },
  { path: '/estado', name: clientsTexts.status, icon: HeartPulse, group: 'platform', needs: [] },
  {
    path: '/equipo',
    name: texts.team.title,
    icon: ShieldCheck,
    group: 'platform',
    needs: ['team'],
  },
  {
    path: '/auditoria',
    name: clientsTexts.audit.title,
    icon: ScrollText,
    group: 'platform',
    needs: ['team'],
  },
];
/** Lo que su rol le deja abrir. El servidor lo comprueba también. */
export const pagesOf = (admin: Admin) =>
  pages.filter(
    ({ needs }) => needs.length === 0 || needs.some((need) => admin.permissions.includes(need)),
  );
export const pageAt = (path: string) =>
  pages.find((p) => p.path !== '/' && `${path}/`.startsWith(`${p.path}/`))?.path ?? '/';
