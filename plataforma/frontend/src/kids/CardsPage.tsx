import { Printer } from 'lucide-react';
import { useState } from 'react';

import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import { type ChildCard, kids } from './api';
import { Picture } from './parts';
import { cardTexts as t } from './texts';

/** Las tarjetas de los niños de un aula, para imprimir y recortar. */
export function CardsPage({ classroom, back }: { classroom: string; back: string }) {
  const [cards, error, setCards] = useLoad((signal) => kids.cards(classroom, signal), classroom);
  const [changing, setChanging] = useState<ChildCard | null>(null);
  return (
    <section className="grid gap-6 print:block">
      <header className="grid justify-items-start gap-3 print:hidden">
        <Link to={back} className="text-brand-ink inline-flex min-h-11 items-center font-semibold">
          {t.back}
        </Link>
        <h1 className="text-4xl font-bold">{t.title}</h1>
        <p className="max-w-[70ch]">{t.detail}</p>
        <Button onClick={() => window.print()}>
          <Printer aria-hidden="true" className="-ml-1 inline size-5" /> {t.print}
        </Button>
      </header>
      <Loaded value={cards} error={error}>
        {(list) =>
          list.length === 0 ? (
            <p className="text-lg">{t.empty}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-3">
              {list.map((c) => (
                <li
                  key={c.id}
                  className="border-muted grid break-inside-avoid content-start justify-items-center gap-2 rounded-2xl border-2 border-dashed bg-white p-4 text-center text-black"
                >
                  <span className="flex items-center gap-3">
                    {c.drawing && <Picture code={c.drawing} className="size-14" />}
                    <strong className="text-xl break-words">{c.name}</strong>
                  </span>
                  <img
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(c.qr)}`}
                    alt={t.qr(c.name)}
                    width={180}
                    height={180}
                    className="size-45"
                  />
                  <button
                    type="button"
                    aria-label={`${t.change}: ${c.name}`}
                    onClick={() => setChanging(c)}
                    className="min-h-11 px-3 underline print:hidden"
                  >
                    {t.change}
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {changing && (
        <Confirm
          title={t.changeAsk(changing.name)}
          detail={t.changeDetail}
          action={t.changeYes}
          onConfirm={async () => setCards(await kids.newCard(classroom, changing.id))}
          onClose={() => setChanging(null)}
        />
      )}
    </section>
  );
}
