import { useState } from 'react';

import { asApiError } from '../http';
import { drawing } from '../questions/board/catalog';
import { DrawingPicker } from '../questions/board/DrawingPicker';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useSubmit } from '../ui/useSubmit';
import { type ClassroomDetail, kids, type KidWay } from './api';
import { Picture } from './parts';
import { staffTexts as t } from './texts';

type Child = ClassroomDetail['children'][number];
const name = (code: string) => drawing(code).name.toLowerCase();

/** Cómo entra un niño: su dibujo y, si están activos, sus dos dibujos secretos y el equipo de su casa. */
export function ChildEntrance({
  room,
  child,
  ways,
  onSaved,
  onBack,
}: {
  room: string;
  child: Child;
  ways: KidWay[];
  onSaved: (detail: ClassroomDetail) => void;
  onBack: () => void;
}) {
  const [link, setLink] = useState<{ link: string; hours: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const draw = (next: string) => {
    setFailed(null);
    kids.draw(room, child.id, next).then(onSaved, (e: unknown) => setFailed(asApiError(e).message));
  };
  const forget = useSubmit(async () => {
    onSaved(await kids.forgetHomes(room, child.id));
    setForgetting(false);
  });
  const secret = useSubmit(async () => onSaved(await kids.newSecret(room, child.id)));
  const invite = useSubmit(async () => {
    setLink(await kids.homeLink(room, child.id));
    setCopied(false);
  });
  const devices = child.devices ?? 0;
  const problem = failed ?? secret.message ?? invite.message ?? forget.message;
  return (
    <div className="grid gap-6">
      {problem && <Notice>{problem}</Notice>}
      {ways.includes('SECRET') && child.secret && (
        <section className="grid justify-items-start gap-3">
          <h3 className="text-xl font-bold">{t.secret.title}</h3>
          <div className="flex items-center gap-3">
            {child.secret.map((code) => (
              <Picture key={code} code={code} className="size-14" />
            ))}
            <p role="status">{t.secret.now(name(child.secret[0]), name(child.secret[1]))}</p>
          </div>
          <p className="text-muted text-[15px]">{t.secret.note}</p>
          <Button look="plain" onClick={secret.run} disabled={secret.busy}>
            {t.secret.change}
          </Button>
        </section>
      )}
      {ways.includes('REMEMBERED') && !child.problem && (
        <section className="grid justify-items-start gap-3">
          <h3 className="text-xl font-bold">{t.home.title}</h3>
          <p>{t.home.devices(devices)}</p>
          <p className="text-muted">{t.home.detail(link?.hours ?? 48)}</p>
          {link && (
            <>
              <p className="bg-soft w-full rounded-xl p-3 break-all">{link.link}</p>
              <p className="text-warn font-semibold">{t.home.careful}</p>
            </>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {link && (
              <>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(t.home.message(child.name, link.link))}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-brand-ink inline-flex min-h-11 items-center font-semibold underline"
                >
                  {t.home.whatsapp}
                </a>
                <Button
                  look="plain"
                  onClick={() =>
                    void navigator.clipboard.writeText(link.link).then(() => setCopied(true))
                  }
                >
                  {copied ? t.copied : t.copy}
                </Button>
              </>
            )}
            <Button look="plain" onClick={invite.run} disabled={invite.busy}>
              {link ? t.home.another : t.home.create}
            </Button>
            {devices > 0 && !forgetting && (
              <Button look="plain" onClick={() => setForgetting(true)}>
                {t.home.forget}
              </Button>
            )}
          </div>
          {forgetting && (
            <div className="bg-soft grid justify-items-start gap-3 rounded-xl p-4">
              <p>{t.home.forgetDetail(child.name)}</p>
              <div className="flex flex-wrap gap-3">
                <Button onClick={forget.run} disabled={forget.busy}>
                  {t.home.forgetYes}
                </Button>
                <Button look="plain" onClick={() => setForgetting(false)}>
                  {t.back}
                </Button>
              </div>
            </div>
          )}
        </section>
      )}
      <section className="grid gap-3">
        <h3 className="text-xl font-bold">{t.drawing}</h3>
        <p className="text-muted">{t.swap}</p>
        <DrawingPicker value={child.drawing} onPick={draw} />
      </section>
      <Button look="plain" className="justify-self-start" onClick={onBack}>
        {t.back}
      </Button>
    </div>
  );
}
