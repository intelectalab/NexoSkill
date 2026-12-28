import { navigate } from '../router';
import { PageTitle } from '../ui/PageTitle';
import { KindCards } from './KindCards';
import { kinds } from './kinds';
import { texts } from './texts';

const t = texts.types;

/** La galería: se prueba cada tipo y se crea desde aquí. */
export const TypesPage = () => (
  <section className="grid gap-7">
    <header className="grid gap-2">
      <PageTitle>{t.title(Object.keys(kinds).length)}</PageTitle>
      <p className="text-muted max-w-[62ch] text-lg">{t.detail}</p>
    </header>
    <KindCards heading="h2" onCreate={(code) => navigate(`/banco/nueva/${code}`)} />
  </section>
);
