import { when } from '../dates';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Setup, type Version, web } from './api';
import { texts } from './texts';

const t = texts.versions;

/** Lo que se publicó antes, para volver. */
export function Versions({
  open,
  own,
  onBack,
  onClose,
}: {
  /** La página está encendida. */
  open: boolean;
  own: boolean;
  onBack: (setup: Setup) => void;
  onClose: () => void;
}) {
  const [versions, error] = useLoad(web.versions, 'versions');
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-4">
        <p>{t.about}</p>
        <Loaded value={versions} error={error}>
          {(list) =>
            list.length === 0 ? (
              <p className="text-muted">{t.none}</p>
            ) : (
              <ul className="divide-line border-line divide-y border-y">
                {list.map((version, i) => (
                  <Row
                    key={version.id}
                    version={version}
                    note={i === 0 ? (open ? t.current : t.latest) : null}
                    onBack={own ? onBack : null}
                  />
                ))}
              </ul>
            )
          }
        </Loaded>
        <Button look="plain" className="justify-self-start" onClick={onClose}>
          {texts.edit.done}
        </Button>
      </div>
    </Dialog>
  );
}

function Row({
  version,
  note,
  onBack,
}: {
  version: Version;
  note: string | null;
  onBack: ((setup: Setup) => void) | null;
}) {
  const back = useSubmit(async () => onBack?.(await web.bringBack(version.id)));
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="min-w-0 break-words">
        <b>{t.one(version.number)}</b>
        <span className="text-muted block">
          {[when(version.at), version.author, note].filter(Boolean).join(' · ')}
        </span>
      </span>
      {onBack && (
        <Button
          look="plain"
          disabled={back.busy}
          aria-label={`${t.back}: ${t.one(version.number)}`}
          onClick={back.run}
        >
          {t.back}
        </Button>
      )}
      {back.message && <Notice>{back.message}</Notice>}
    </li>
  );
}
