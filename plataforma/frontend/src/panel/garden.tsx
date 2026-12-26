import { Blocks, BookOpen, CheckSquare, Megaphone, MessageSquareText } from 'lucide-react';
import type { ReactNode } from 'react';

import { type GardenDay, kinder } from '../kinder/api';
import { texts as kinderTexts } from '../kinder/texts';
import { messages } from '../messages/api';
import { notices } from '../notices/api';
import { useMay } from '../permissions';
import { useFeature } from '../template';
import { Link } from '../ui/Link';
import { Loaded } from '../ui/Loaded';
import { useLoad } from '../ui/useLoad';
import type { BlockId } from './api';
import { Row } from './Board';
import { type Figure, Pending, type PendingLine } from './parts';
import { texts } from './texts';

const t = texts.garden;

/** Lo que cambia en el panel de un jardín: el día de hoy en lugar de las cifras de siempre. */
export interface Garden {
  figures: Figure[];
  title: string;
  /** Van por delante; las demás cajas empiezan apagadas. */
  first: BlockId[];
  /** `more`: lo demás que espera y no es del aula, como un pago. */
  pending: (more: PendingLine[]) => ReactNode;
  body: Partial<Record<BlockId, () => ReactNode>>;
}

/** Null si la institución no es un jardín: entonces no pide nada. */
export function useGarden(on: boolean, teaches: boolean): Garden | null {
  const families = useFeature('families');
  const attends = useMay('attendance.take');
  const [day, dayError] = useLoad(
    (signal) => (on ? kinder.today(signal) : Promise.resolve(null)),
    `day:${String(on)}`,
  );
  const [talks, talksError] = useLoad(
    (signal) => (on && families ? messages.list(signal) : Promise.resolve([])),
    `talks:${String(on && families)}`,
  );
  const [sent, sentError] = useLoad(
    (signal) => (on ? notices.announcements(signal) : Promise.resolve([])),
    `sent:${String(on)}`,
  );
  if (!on) return null;

  const unanswered = talks?.filter((m) => !m.last_mine).length;
  const waiting = sent?.flatMap((a) => (a.acks && a.acks.of > a.acks.done ? [a.acks] : []));
  const missing = waiting?.reduce((sum, a) => sum + a.of - a.done, 0);
  const course = day?.course_id ? `/cursos/${day.course_id}` : '/cursos';
  const lines: PendingLine[] = [
    {
      n: attends ? (day?.unmarked ?? 0) : 0,
      text: () => t.attendance,
      to: course,
      open: 'attendance',
      icon: CheckSquare,
      after: true,
    },
    {
      n: teaches && attends ? (day?.untold ?? 0) : 0,
      text: () => t.agenda,
      to: course,
      open: 'day',
      icon: BookOpen,
      after: true,
    },
    {
      n: unanswered ?? 0,
      text: () => t.answer,
      to: '/mensajes',
      icon: MessageSquareText,
      after: true,
    },
    { n: missing ?? 0, text: () => t.remind, to: '/anuncios', icon: Megaphone, after: true },
  ];

  return {
    title: t.todo,
    first: teaches ? ['pending', 'support'] : ['pending', 'rooms'],
    figures: [
      {
        to: course,
        icon: CheckSquare,
        text: [t.children, day ? t.unmarked(day.unmarked, day.children) : ''],
        value: day?.present,
        of: day?.children,
      },
      ...(families
        ? [
            {
              to: '/mensajes',
              icon: MessageSquareText,
              text: [t.unanswered, t.ofFamilies] as const,
              value: unanswered,
            },
          ]
        : []),
      {
        to: '/anuncios',
        icon: Megaphone,
        text: [t.missing, waiting ? t.inAnnouncements(waiting.length) : ''],
        value: missing,
      },
      {
        to: '/cursos',
        icon: Blocks,
        text: [t.games, day ? t.assigned(day.games.assigned) : ''],
        value: day
          ? day.games.percent === null
            ? '—'
            : `${String(day.games.percent)}%`
          : undefined,
      },
    ],
    pending: (more) => (
      <Loaded
        value={day && talks && sent ? lines : null}
        error={dayError ?? talksError ?? sentError}
      >
        {(all) => <Pending lines={[...all, ...more]} none={t.none} />}
      </Loaded>
    ),
    body: {
      rooms: () => (
        <Loaded value={day} error={dayError}>
          {(d) => <Rooms day={d} />}
        </Loaded>
      ),
      support: () => (
        <Loaded value={day} error={dayError}>
          {(d) => <Support day={d} />}
        </Loaded>
      ),
    },
  };
}

function Rooms({ day }: { day: GardenDay }) {
  if (day.rooms.length === 0) return <p className="text-muted">{t.noRooms}</p>;
  return (
    <ul>
      {day.rooms.map((r) => (
        <Row key={r.id} title={r.name} detail={r.teachers.join(', ') || t.noTeacher}>
          <span className="whitespace-nowrap tabular-nums">{t.came(r.present, r.children)}</span>
        </Row>
      ))}
    </ul>
  );
}

function Support({ day }: { day: GardenDay }) {
  if (day.help.length === 0) return <p className="text-muted">{t.noHelp}</p>;
  return (
    <>
      <ul>
        {day.help.map((h) => (
          <Row
            key={h.id}
            title={
              day.course_id ? (
                <Link
                  to={`/cursos/${day.course_id}`}
                  open="areas"
                  className="text-brand-ink underline"
                >
                  {h.name}
                </Link>
              ) : (
                h.name
              )
            }
            detail={h.areas.map((a) => kinderTexts.areas[a]).join(', ')}
          />
        ))}
      </ul>
      {day.more_help > 0 && <p className="text-muted">{t.more(day.more_help)}</p>}
    </>
  );
}
