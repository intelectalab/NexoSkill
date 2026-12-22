import type { ReactNode } from 'react';

import type { Level } from '../theme/palette';
import { NameTag } from './NameTag';
import { Scene } from './Scene';

export interface Welcome {
  title: string;
  text: string;
}

/**
 * Página de una sola tarea: ingresar, elegir contraseña, avisos. A un lado, el forro de la institución con el
 * dibujo de su tipo, o con su foto si la subió; al otro, lo que hay que hacer.
 */
export function Card({
  owner = { name: 'NexoSkill' },
  welcome,
  title,
  children,
}: {
  owner?: { name: string; logo?: string | null; photo?: string | null; level?: Level };
  welcome?: Welcome;
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[11fr_9fr] lg:grid-rows-1">
      <div className="bg-side text-side-ink clean:bg-brand-tint relative isolate flex flex-col overflow-hidden lg:sticky lg:top-0 lg:h-dvh">
        {owner.photo && (
          <>
            <img
              src={owner.photo}
              alt=""
              className="absolute inset-0 -z-10 size-full object-cover"
            />
            {/* El color cubre la foto donde va el texto, y abajo la deja ver */}
            <span className="from-side via-side/85 to-side/20 absolute inset-0 -z-10 bg-linear-to-b via-55%" />
          </>
        )}
        <span aria-hidden="true" className="spine flat:hidden absolute inset-0" />
        <div className="relative grid gap-4 py-5 pr-5 pl-8 sm:gap-6 lg:gap-8 lg:px-14 lg:pt-12 xl:px-20">
          <div className="max-w-sm justify-self-start">
            <NameTag title={owner.name} logo={owner.logo} large own />
          </div>
          {welcome && (
            <div className="grid gap-4">
              <p className="font-display max-w-[18ch] text-2xl leading-[1.08] font-bold text-balance break-words sm:text-4xl xl:text-5xl">
                {welcome.title}
              </p>
              <p className="max-w-[46ch] max-lg:hidden lg:text-lg">{welcome.text}</p>
            </div>
          )}
        </div>
        <div
          className={`relative min-h-0 flex-1 px-6 max-lg:flex-none lg:px-14 xl:px-20 ${welcome ? 'h-36 sm:h-52' : 'h-28 sm:h-40'} lg:h-auto lg:pt-6`}
        >
          {!owner.photo && (
            <Scene
              name={owner.level ?? 'TEAM'}
              className="clean:text-brand mx-auto size-full max-w-3xl"
            />
          )}
        </div>
      </div>
      <div className="bg-surface grid items-start px-5 py-8 sm:place-items-center sm:px-10">
        <div className="grid w-full max-w-md gap-5">
          <h1 className="text-3xl font-bold text-balance break-words sm:text-4xl">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
