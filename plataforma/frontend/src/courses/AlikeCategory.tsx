import { type ApiError, asApiError } from '../http';
import { useSay } from '../template';
import { Button } from '../ui/Button';
import type { AlikeName } from './api';
import { texts } from './texts';

const t = texts.categories;

/** Lo que el servidor encontró parecido, con el nombre que se quería crear. Null: el problema es otro. */
export const alikeOf = (error: unknown, name: string) => {
  const { code, body }: ApiError = asApiError(error);
  return code === 'ALIKE'
    ? { name: name.trim(), found: (body as { alike: AlikeName[] }).alike }
    : null;
};
export type Alike = NonNullable<ReturnType<typeof alikeOf>>;

/** «Ya existe «Excel» con 23 cursos. ¿Querías esa?» No lo prohíbe: obliga a mirar. */
export function AlikeCategory({
  alike: { name, found },
  busy,
  onUse,
  onCreate,
}: {
  alike: Alike;
  busy: boolean;
  onUse: (name: string) => void;
  onCreate: () => void;
}) {
  const say = useSay();
  return (
    <div role="group" aria-label={t.alikeLabel} className="bg-warn-soft grid gap-3 rounded-xl p-4">
      <p role="alert">
        {found.map((c) => say(t.exists(c.path, c.courses))).join(' ')} {t.wanted(found.length)}
      </p>
      <div className="flex flex-wrap gap-3">
        {found.map((c) => (
          <Button key={c.id} disabled={busy} onClick={() => onUse(c.name)}>
            {t.use(c.name)}
          </Button>
        ))}
        <Button look="plain" disabled={busy} onClick={onCreate}>
          {t.createAnyway(name)}
        </Button>
      </div>
    </div>
  );
}
