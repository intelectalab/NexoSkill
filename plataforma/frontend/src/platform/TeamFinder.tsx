import { Plus, School } from 'lucide-react';
import { useEffect, useState } from 'react';

import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { FinderBox, type Hit, matching } from '../ui/FinderBox';
import type { Admin } from './api';
import { clientsApi, type KeptClient } from './clientsApi';
import { teamCreates } from './create';
import { finderTexts as t } from './finderTexts';
import { groups, pagesOf } from './menu';

/** Buscador del equipo, con Ctrl K: sus pantallas, lo que puede crear y los clientes. */
export function TeamFinder({ admin, onClose }: { admin: Admin; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [clients, setClients] = useState<KeptClient[]>([]);
  const words = query.trim();
  const sees = admin.permissions.includes('leads');
  const go = (path: string, open = false) => {
    onClose();
    navigate(path, { open });
  };
  useEffect(() => {
    if (!sees) return;
    const controller = new AbortController();
    clientsApi.all(controller.signal).then(
      (all) => {
        if (!controller.signal.aborted) setClients(all);
      },
      // Sin la lista se siguen encontrando las pantallas
      () => undefined,
    );
    return () => controller.abort();
  }, [sees]);

  const hits: Hit[] = [
    ...pagesOf(admin).map((page) => ({
      key: page.path,
      title: page.name,
      detail: page.group ? groups[page.group][0] : '',
      icon: page.icon,
      go: () => go(page.path),
    })),
    ...(words === ''
      ? []
      : teamCreates(admin).map((one) => ({
          key: `+${one.path}`,
          title: `${t.create}: ${one.label.toLowerCase()}`,
          detail: '',
          icon: Plus,
          go: () => go(one.path, true),
        }))),
    ...(words.length < 2
      ? []
      : clients.map((c) => ({
          key: c.id,
          title: c.name,
          detail: t.client,
          icon: School,
          go: () => go(`/clientes/${c.id}`),
        }))),
  ];
  return (
    <FinderBox
      label={t.short}
      hint={t.hint}
      nothing={t.nothing}
      query={query}
      onQuery={setQuery}
      hits={matching(hits, words)}
      onClose={onClose}
    />
  );
}

/** «+ Crear» del equipo: solo lo que su rol le deja. */
export function TeamCreate({ admin, onClose }: { admin: Admin; onClose: () => void }) {
  return (
    <Dialog title={t.create} onClose={onClose}>
      <div className="grid gap-5">
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {teamCreates(admin).map(({ path, label, icon: Icon }) => (
            <li key={path} className="grid">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(path, { open: true });
                }}
                className="border-line hover:bg-soft grid min-h-20 content-start gap-2 rounded-xl border p-3 text-left leading-tight font-semibold break-words"
              >
                <Icon aria-hidden="true" className="text-brand-ink size-6" strokeWidth={1.8} />
                {label}
              </button>
            </li>
          ))}
        </ul>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </Dialog>
  );
}
