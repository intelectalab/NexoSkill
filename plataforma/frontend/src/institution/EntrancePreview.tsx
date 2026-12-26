import { Scene } from '../ui/Scene';
import type { Institution } from './api';
import { texts } from './texts';
import { welcomeFor } from './welcome';

const t = texts.signIn;

/** El ingreso en pequeño, como está guardado ahora. Solo se mira. */
export function EntrancePreview({ institution }: { institution: Institution }) {
  const welcome = welcomeFor(institution);
  return (
    <div
      aria-hidden="true"
      className="border-line grid overflow-hidden rounded-xl border sm:grid-cols-[11fr_9fr]"
    >
      <div className="bg-side text-side-ink clean:bg-brand-tint grid content-between gap-4 p-5">
        <span className="font-bold break-words">{institution.name}</span>
        <span className="font-display text-2xl leading-tight font-bold text-balance break-words">
          {welcome.title}
        </span>
        <span className="break-words">{welcome.text}</span>
        {institution.photo ? (
          <img src={institution.photo} alt="" className="h-32 w-full rounded-lg object-cover" />
        ) : (
          <Scene name={institution.level} className="clean:text-brand h-32 w-full" />
        )}
      </div>
      <div className="bg-surface grid content-center gap-3 p-5">
        <b className="text-xl">{t.title}</b>
        {[t.identifier, t.password].map((label) => (
          <span key={label} className="grid gap-1">
            <span className="font-semibold">{label}</span>
            <span className="border-muted block h-10 rounded-xl border" />
          </span>
        ))}
        <span className="bg-brand text-on-brand rounded-button py-2 text-center font-semibold">
          {t.submit}
        </span>
      </div>
    </div>
  );
}
