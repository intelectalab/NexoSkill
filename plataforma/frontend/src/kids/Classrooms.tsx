import { useState } from 'react';

import { drawing } from '../questions/board/catalog';
import { DrawingPicker } from '../questions/board/DrawingPicker';
import { navigate } from '../router';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { useSubmit } from '../ui/useSubmit';
import { type Classroom, type ClassroomDetail, type Code, type Door, kids } from './api';
import { Picture } from './parts';
import { RoomGames } from './RoomGames';
import { staffTexts as t } from './texts';

const state = (door: Door | null) =>
  door === null
    ? t.closed
    : t.open(
        new Date(door.closes_at).toLocaleTimeString('es-PE', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
        door.devices,
      );

/** «Mis aulas», para quien enseña en el jardín. */
export function RoomsPage() {
  return (
    <section className="grid gap-6">
      <h1 className="text-4xl font-bold">{t.rooms}</h1>
      <Classrooms />
    </section>
  );
}

/** El ingreso con dibujos de las secciones de kinder. Quien no tiene ninguna no ve nada. */
export function Classrooms() {
  const [version, setVersion] = useState(0);
  const [list] = useLoad((signal) => kids.classrooms(signal), String(version));
  const [open, setOpen] = useState<Classroom | null>(null);
  const [games, setGames] = useState<Classroom | null>(null);
  if (list === null || list.length === 0) return null;
  return (
    <section className="grid gap-3">
      <h2 className="text-2xl font-bold">{t.title}</h2>
      <p className="text-muted">{t.detail}</p>
      <ul className="grid gap-4 sm:grid-cols-2">
        {list.map((c) => (
          <li
            key={c.id}
            className="border-line bg-surface grid content-start gap-3 rounded-2xl border p-5"
          >
            <h3 className="text-xl font-bold break-words">{c.name}</h3>
            <p className={c.open ? 'text-ok font-semibold' : 'text-muted'}>{state(c.open)}</p>
            <div className="flex flex-wrap gap-3">
              <Button
                look="plain"
                aria-label={`${t.prepare}: ${c.name}`}
                onClick={() => setOpen(c)}
              >
                {t.prepare}
              </Button>
              <Button
                look="plain"
                aria-label={`${t.games.title}: ${c.name}`}
                onClick={() => setGames(c)}
              >
                {t.games.title}
              </Button>
              <Button
                look="plain"
                aria-label={`${t.cards}: ${c.name}`}
                onClick={() => navigate(`/aulas/${c.id}`)}
              >
                {t.cards}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {games && <RoomGames classroom={games} onClose={() => setGames(null)} />}
      {open && (
        <Entrance
          classroom={open}
          onClose={() => {
            setOpen(null);
            setVersion((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

function Entrance({ classroom, onClose }: { classroom: Classroom; onClose: () => void }) {
  const { id, name } = classroom;
  const [detail, error, setDetail] = useLoad((signal) => kids.classroom(id, signal), id);
  const [code, setCode] = useState<Code | null>(null);
  const [closing, setClosing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [child, setChild] = useState<ClassroomDetail['children'][number] | null>(null);

  const show = useSubmit(async () => {
    const next = await kids.open(id);
    setCode(next);
    setCopied(false);
    if (detail) setDetail({ ...detail, open: next.open });
  });
  const close = useSubmit(async () => {
    await kids.close(id);
    setCode(null);
    setClosing(false);
    if (detail) setDetail({ ...detail, open: null });
  });

  if (child)
    return (
      <Dialog key="child" title={t.choose(child.name)} onClose={() => setChild(null)} wide>
        <div className="grid gap-4">
          <p className="text-muted">{t.swap}</p>
          <DrawingPicker
            value={child.drawing}
            onPick={(next) => {
              void kids.draw(id, child.id, next).then((saved) => {
                setDetail(saved);
                setChild(null);
              });
            }}
          />
          <Button look="plain" className="justify-self-start" onClick={() => setChild(null)}>
            {t.back}
          </Button>
        </div>
      </Dialog>
    );

  return (
    <Dialog key="entrance" title={`${t.title}: ${name}`} onClose={onClose} wide>
      <Loaded value={detail} error={error}>
        {({ open, children }) => (
          <div className="grid gap-6">
            <p role="status" className={open ? 'text-ok font-semibold' : 'text-muted'}>
              {state(open)}
            </p>
            {(show.fields.door ?? show.message) && (
              <Notice>{show.fields.door ?? show.message}</Notice>
            )}
            {code && (
              <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(code.qr)}`}
                  alt={t.qrAlt}
                  width={260}
                  height={260}
                  className="w-full max-w-65 justify-self-center rounded-xl bg-white p-2"
                />
                <div className="grid justify-items-start gap-3">
                  <p>{t.scan(code.minutes)}</p>
                  {code.pin && (
                    <p>
                      {t.pin}
                      <strong className="block text-4xl tracking-[0.15em] tabular-nums">
                        {code.pin.slice(0, 3)} {code.pin.slice(3)}
                      </strong>
                    </p>
                  )}
                  <p className="text-warn font-semibold">{t.careful}</p>
                  <Button
                    look="plain"
                    onClick={() =>
                      void navigator.clipboard.writeText(code.link).then(() => setCopied(true))
                    }
                  >
                    {copied ? t.copied : t.copy}
                  </Button>
                  <Button look="plain" onClick={() => location.assign(code.link)}>
                    {t.here}
                  </Button>
                  <p className="text-muted text-[15px]">{t.hereNote}</p>
                </div>
              </div>
            )}
            {closing ? (
              <div className="bg-soft grid justify-items-start gap-3 rounded-xl p-4">
                <p>{t.closeDetail}</p>
                {close.message && <Notice>{close.message}</Notice>}
                <div className="flex flex-wrap gap-3">
                  <Button onClick={close.run} disabled={close.busy}>
                    {t.closeYes}
                  </Button>
                  <Button look="plain" onClick={() => setClosing(false)}>
                    {t.back}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={show.run}
                  disabled={show.busy || children.length === 0}
                  look={code ? 'plain' : 'main'}
                >
                  {code ? t.another : t.show}
                </Button>
                {open && (
                  <Button look="plain" onClick={() => setClosing(true)}>
                    {t.close}
                  </Button>
                )}
              </div>
            )}
            <section className="grid gap-3">
              <h3 className="text-xl font-bold">{t.children}</h3>
              <ul className="grid gap-2 sm:grid-cols-2">
                {children.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-label={t.change(
                        c.name,
                        c.drawing ? drawing(c.drawing).name : t.noDrawing,
                      )}
                      onClick={() => setChild(c)}
                      className="border-line hover:border-brand-ink flex h-full w-full items-center gap-3 rounded-xl border-2 p-2 text-left"
                    >
                      {c.drawing ? (
                        <Picture code={c.drawing} className="size-14" />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="border-muted size-14 shrink-0 rounded-full border-2 border-dashed"
                        />
                      )}
                      <span className="min-w-0">
                        <span className="block font-semibold break-words">{c.name}</span>
                        {c.problem && (
                          <span className="text-warn block text-[15px]">
                            {t.problems[c.problem]}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <Button look="plain" className="justify-self-start" onClick={onClose}>
              {t.finish}
            </Button>
          </div>
        )}
      </Loaded>
    </Dialog>
  );
}
