import { useSay } from '../../template';
import { Link } from '../../ui/Link';
import { Notice } from '../../ui/Notice';
import { Switch } from '../../ui/Switch';
import { useLoad } from '../../ui/useLoad';
import { useSubmit } from '../../ui/useSubmit';
import { limits } from './api';
import { limitTexts } from './texts';

const t = limitTexts.chat;

/** Dentro de «Ayuda con IA para tus alumnos»: el chat, que se enciende aparte, y el camino a sus límites. */
export function ChatSwitch({ helps }: { helps: boolean }) {
  const say = useSay();
  const [now, , setNow] = useLoad(limits.show, 'limites');
  const turn = useSubmit(async () => setNow(await limits.chat(now?.chat_on !== true)));
  return (
    <div className="border-line grid gap-2 border-t pt-4">
      {helps && now && (
        <>
          <Switch
            label={now.chat_on ? t.on : t.off}
            name={t.title}
            on={now.chat_on}
            onChange={turn.run}
          />
          <p className="text-muted">{say(t.about)}</p>
        </>
      )}
      {turn.message && <Notice>{turn.message}</Notice>}
      <Link
        to="/creditos-ia/limites"
        className="text-brand-ink inline-flex min-h-11 items-center justify-self-start font-semibold underline"
      >
        {t.more}
      </Link>
    </div>
  );
}
