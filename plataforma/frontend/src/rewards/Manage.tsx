import { Empty } from '../ui/Empty';
import { Plus } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { asApiError } from '../http';
import { card, Quiet, Tag } from '../participation/common';
import { useMay } from '../permissions';
import { Button } from '../ui/Button';
import { Confirm } from '../ui/Confirm';
import { Loaded } from '../ui/Loaded';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { type Badge, type Challenge, type Look, type Managed, rewards } from './api';
import { BadgeForm } from './BadgeForm';
import { ChallengeForm } from './ChallengeForm';
import { Medal } from './Medal';
import { type Tab, Tabs } from './Tabs';
import { texts } from './texts';

const t = texts.manage;

/** Los retos y las insignias, para el docente y el administrador. */
export function Manage({ tab }: { tab: Tab }) {
  const [data, error, setData] = useLoad((signal) => rewards.manage(signal), 'manage');
  return (
    <section className="grid gap-6">
      <Tabs tab={tab} />
      <Loaded value={data} error={error}>
        {(now) =>
          tab === 'challenges' ? (
            <Challenges data={now} onChange={setData} />
          ) : (
            <Badges data={now} onChange={setData} />
          )
        }
      </Loaded>
    </section>
  );
}

interface Props {
  data: Managed;
  onChange: (next: Managed) => void;
}

function Top({
  about,
  action,
  onCreate,
}: {
  about: string;
  action: string;
  onCreate?: (() => void) | undefined;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <p className="text-muted max-w-[60ch] flex-1 basis-72 text-lg">{about}</p>
      {onCreate && (
        <Button onClick={onCreate}>
          <Plus aria-hidden="true" className="-ml-1 inline size-5" /> {action}
        </Button>
      )}
    </div>
  );
}

function Row({
  look,
  tags,
  children,
  actions,
}: {
  look: Look;
  tags: ReactNode;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <li className={`${card} content-between`}>
      <div className="flex items-start gap-4">
        <Medal look={look} />
        <div className="grid min-w-0 flex-1 gap-1">
          {children}
          <p className="flex flex-wrap gap-2 empty:hidden">{tags}</p>
        </div>
      </div>
      {actions && <div className="-mx-3 flex flex-wrap">{actions}</div>}
    </li>
  );
}

function Challenges({ data, onChange }: Props) {
  const edits = useMay('rewards.manage');
  const [open, setOpen] = useState<'create' | Challenge | null>(null);
  const [removing, setRemoving] = useState<Challenge | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const publish = async (c: Challenge) => {
    setProblem(null);
    try {
      onChange(await rewards.publish(c.id, c.status === 'DRAFT'));
    } catch (e) {
      const { fields, message } = asApiError(e);
      setProblem(fields.publish ?? message);
    }
  };
  const canCreate = data.topics.length > 0;
  return (
    <>
      <Top
        about={canCreate ? t.aboutChallenges : t.noTopics}
        action={t.createChallenge}
        onCreate={canCreate && edits ? () => setOpen('create') : undefined}
      />
      {problem && <Notice>{problem}</Notice>}
      {data.challenges.length === 0 ? (
        <Empty>{t.noChallenges}</Empty>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {data.challenges.map((c) => (
            <Row
              key={c.id}
              look={c.badge}
              tags={
                <>
                  {c.status === 'DRAFT' && <Tag>{t.draft}</Tag>}
                  {!c.enough && <Tag warn>{t.few}</Tag>}
                </>
              }
              actions={
                edits &&
                c.mine && (
                  <>
                    <Quiet onClick={() => void publish(c)}>
                      {c.status === 'DRAFT' ? t.publish : t.hide}
                      <span className="sr-only">{t.of(c.title)}</span>
                    </Quiet>
                    <Quiet onClick={() => setOpen(c)}>
                      {t.edit}
                      <span className="sr-only">{t.of(c.title)}</span>
                    </Quiet>
                    <Quiet onClick={() => setRemoving(c)}>
                      {t.remove}
                      <span className="sr-only">{t.of(c.title)}</span>
                    </Quiet>
                  </>
                )
              }
            >
              <h2 className="text-xl font-bold break-words">{c.title}</h2>
              <p className="text-muted">{[...c.topics, texts.level(c.level)].join(' · ')}</p>
              <p>{texts.facts(c.questions, c.goal, c.minutes)}</p>
              <p className="font-semibold">{texts.prize(c.points, c.badge.name)}</p>
              <p className="text-muted">{t.won(c.won)}</p>
              {c.status === 'PUBLISHED' && !c.enough && <p>{t.fewDetail}</p>}
            </Row>
          ))}
        </ul>
      )}
      {open !== null && (
        <ChallengeForm
          data={data}
          challenge={open === 'create' ? null : open}
          onSaved={(next) => {
            onChange(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeChallenge(removing.title)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => onChange(await rewards.removeChallenge(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}

function Badges({ data, onChange }: Props) {
  const edits = useMay('rewards.manage');
  const [open, setOpen] = useState<'create' | Badge | null>(null);
  const [removing, setRemoving] = useState<Badge | null>(null);
  const canCreate = data.admin || Object.keys(data.courses).length > 0;
  return (
    <>
      <Top
        about={t.aboutBadges}
        action={t.createBadge}
        onCreate={canCreate && edits ? () => setOpen('create') : undefined}
      />
      {data.badges.length === 0 ? (
        <Empty>{t.noBadges}</Empty>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {data.badges.map((b) => (
            <Row
              key={b.id}
              look={b}
              tags={
                <>
                  <Tag>{b.course ?? t.everywhere}</Tag>
                  {!b.active && <Tag warn>{t.paused}</Tag>}
                </>
              }
              actions={
                edits &&
                b.mine && (
                  <>
                    <Quiet onClick={() => setOpen(b)}>
                      {t.edit}
                      <span className="sr-only">{t.of(b.name)}</span>
                    </Quiet>
                    <Quiet onClick={() => setRemoving(b)}>
                      {t.remove}
                      <span className="sr-only">{t.of(b.name)}</span>
                    </Quiet>
                  </>
                )
              }
            >
              <h2 className="text-xl font-bold break-words">{b.name}</h2>
              <p>
                {b.rule === 'COURSES' && b.course ? texts.finishThis : texts.rules[b.rule](b.goal)}
              </p>
              {b.description && <p className="text-muted break-words">{b.description}</p>}
              <p className="text-muted">{t.won(b.won)}</p>
            </Row>
          ))}
        </ul>
      )}
      {open !== null && (
        <BadgeForm
          data={data}
          badge={open === 'create' ? null : open}
          onSaved={(next) => {
            onChange(next);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {removing && (
        <Confirm
          title={t.removeBadge(removing.name)}
          detail={t.removeDetail}
          action={t.remove}
          onConfirm={async () => onChange(await rewards.removeBadge(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
}
