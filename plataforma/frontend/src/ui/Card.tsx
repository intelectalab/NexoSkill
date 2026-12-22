import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

import { NameTag } from './NameTag';

export interface Welcome {
  title: string;
  text: string;
  /** Lo que se encuentra al entrar. */
  inside: readonly string[];
}

/** Página de una sola tarea: ingresar, elegir contraseña, avisos. El forro de la institución y, al lado, la hoja. */
export function Card({
  owner = { name: 'NexoSkill' },
  welcome,
  title,
  children,
}: {
  owner?: { name: string; logo?: string | null; photo?: string | null };
  welcome?: Welcome;
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-2 lg:grid-rows-1">
      <div className="bg-side text-side-ink clean:border-line clean:max-lg:border-b clean:lg:border-r relative grid overflow-hidden py-6 pr-6 pl-9 sm:py-8 lg:p-14 lg:pl-20">
        {owner.photo && (
          <>
            <img src={owner.photo} alt="" className="absolute inset-0 size-full object-cover" />
            {/* El color encima de la foto, para que el texto se lea */}
            <span className="bg-side/88 absolute inset-0" />
          </>
        )}
        <span aria-hidden="true" className="spine flat:hidden absolute inset-0" />
        <div
          className={`relative grid w-full gap-6 lg:gap-10 ${welcome ? 'max-w-xl content-between' : 'max-w-sm content-center lg:mx-auto'}`}
        >
          <div className="max-w-sm">
            <NameTag title={owner.name} logo={owner.logo} large own />
          </div>
          {welcome && (
            <>
              <div className="grid gap-5">
                <p className="font-display text-2xl leading-[1.08] font-bold text-balance break-words sm:text-4xl xl:text-5xl">
                  {welcome.title}
                </p>
                <p className="max-w-[46ch] max-lg:hidden lg:text-lg">{welcome.text}</p>
                <ul className="grid gap-3 max-lg:hidden">
                  {welcome.inside.map((line) => (
                    <li key={line} className="flex items-start gap-3">
                      <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-side-muted max-lg:hidden">NexoSkill</p>
            </>
          )}
        </div>
      </div>
      <div className="grid items-start px-4 py-8 sm:place-items-center">
        <div className="grid w-full max-w-md gap-5 p-2 sm:p-6">
          <h1 className="text-4xl font-bold text-balance break-words">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
