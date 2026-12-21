import { useState } from 'react';

import { Button } from '../ui/Button';
import { api, type Institution, type Me } from './api';
import { ChangePassword } from './ChangePassword';
import { People } from './people/People';
import { texts } from './texts';

const t = texts.home;

export function Home({
  institution,
  me,
  onLeave,
}: {
  institution: Institution;
  me: Me;
  onLeave: () => void;
}) {
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="border-t-8" style={{ borderTopColor: institution.brand_color }}>
      <div className="mx-auto grid max-w-4xl gap-6 px-4 py-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold break-words">{institution.name}</p>
            <p className="text-muted">{t.hello(me.first_name)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button look="plain" onClick={() => setChanging(true)}>
              {t.changePassword}
            </Button>
            <Button look="plain" onClick={() => void api.signOut().then(onLeave, onLeave)}>
              {t.signOut}
            </Button>
          </div>
        </header>
        <p role="status" className={notice ? 'text-ok font-semibold' : 'sr-only'}>
          {notice}
        </p>
        {me.role === 'COORDINATOR' ? (
          <People me={me} onLeave={onLeave} />
        ) : (
          <main className="border-line bg-surface rounded-2xl border p-8">
            <h1 className="text-3xl font-bold">{t.hello(me.first_name)}</h1>
            <p className="text-muted text-lg">{t.soon}</p>
          </main>
        )}
      </div>
      {changing && (
        <ChangePassword
          me={me}
          onSaved={() => {
            setChanging(false);
            setNotice(texts.change.done);
          }}
          onClose={() => setChanging(false)}
        />
      )}
    </div>
  );
}
