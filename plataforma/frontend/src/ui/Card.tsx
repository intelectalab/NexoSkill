import type { ReactNode } from 'react';

import { NameTag } from './NameTag';

/** Página de una sola tarea: ingresar, elegir contraseña, avisos. El forro de la institución y, al lado, la hoja. */
export function Card({
  owner = { name: 'NexoSkill' },
  title,
  children,
}: {
  owner?: { name: string; logo?: string | null };
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-dvh grid-rows-[auto_1fr] lg:grid-cols-[2fr_3fr] lg:grid-rows-1">
      <div className="bg-side spine grid py-6 pr-6 pl-9 sm:py-8 lg:place-items-center lg:p-12">
        <div className="w-full max-w-sm">
          <NameTag title={owner.name} logo={owner.logo} large />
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
