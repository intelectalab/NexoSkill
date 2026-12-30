import { Check, LogOut } from 'lucide-react';
import { type ReactNode, useContext, useState } from 'react';

import { texts as certificateTexts } from '../certificates/texts';
import { texts as moodleTexts } from '../moodle/texts';
import { EmailChoice } from '../notices/EmailChoice';
import { useMay } from '../permissions';
import { navigate } from '../router';
import { Tabs } from '../support/Tabs';
import { texts as teacherTexts } from '../teachers/texts';
import { TemplateContext } from '../template';
import { type SchemeChoice, setScheme, useScheme } from '../theme/scheme';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Link } from '../ui/Link';
import { PageNote, PageTitle } from '../ui/PageTitle';
import { plainDay } from '../dates';
import { useLoad } from '../ui/useLoad';
import { api, type Me } from './api';
import { ChangePassword } from './ChangePassword';
import { ACCOUNT_PATH } from './paths';
import { texts } from './texts';

const t = texts.account;
type Part = keyof typeof t.parts;

/** «Mi cuenta»: quién soy, qué avisos recibo y mi contraseña, cada cosa en su pestaña y con su dirección. */
export function Account({
  me,
  part,
  onSignOut,
}: {
  me: Me;
  part: string | undefined;
  onSignOut: () => void;
}) {
  const own = !me.guest && !me.moodle && !me.visit;
  const parts: Partial<Record<Part, string>> = {
    perfil: t.parts.perfil,
    ...(me.email && { avisos: t.parts.avisos }),
    ...(own && { seguridad: t.parts.seguridad }),
  };
  const shown: Part = part !== undefined && part in parts ? (part as Part) : 'perfil';

  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-2">
          <PageTitle>{texts.shell.account}</PageTitle>
          <PageNote>{t.detail}</PageNote>
        </div>
        <Button look="plain" onClick={onSignOut}>
          <LogOut aria-hidden="true" className="-ml-1 inline size-5" /> {texts.home.signOut}
        </Button>
      </header>
      {Object.keys(parts).length > 1 && (
        <Tabs
          label={t.see}
          options={parts as Record<Part, string>}
          value={shown}
          count={undefined}
          onChange={(next) =>
            navigate(next === 'perfil' ? ACCOUNT_PATH : `${ACCOUNT_PATH}/${next}`)
          }
        />
      )}
      {shown === 'perfil' && (
        <>
          <Profile me={me} own={own} />
          <Scheme />
          {own && me.role === 'TEACHER' && (
            <Link to="/certificados" className="text-brand-ink font-semibold">
              {certificateTexts.mine.title}
            </Link>
          )}
        </>
      )}
      {shown === 'avisos' && (
        <Box>
          <EmailChoice />
        </Box>
      )}
      {shown === 'seguridad' && <Password me={me} />}
    </section>
  );
}

function Box({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="border-line bg-surface grid gap-5 rounded-2xl border p-5 sm:p-6">
      {title && <h2 className="text-xl font-bold">{title}</h2>}
      {children}
    </section>
  );
}

function Profile({ me, own }: { me: Me; own: boolean }) {
  const { personal } = useContext(TemplateContext);
  const manages = useMay('people.manage') && me.role === 'COORDINATOR';
  const [more] = useLoad(
    (signal) => (own ? api.mineOwn(signal) : Promise.resolve([])),
    String(own),
  );
  const name = `${me.first_name} ${me.last_name}`.trim();
  const role = me.role_name ?? t.roles[me.role];
  const locked = { readOnly: true, className: 'read-only:bg-soft read-only:border-line' };
  return (
    <Box title={t.data}>
      <div className="flex items-center gap-4">
        <Avatar first={me.first_name} last={me.last_name} large />
        <div className="grid min-w-0">
          <p className="text-lg leading-tight font-bold break-words">{name}</p>
          <p className="text-muted">
            {me.guest ? teacherTexts.guestAccount : me.moodle ? moodleTexts.account : role}
          </p>
        </div>
      </div>
      {own && (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t.firstName} value={me.first_name} {...locked} />
            <Field label={t.lastName} value={me.last_name} {...locked} />
            {me.email && <Field label={t.email} value={me.email} {...locked} />}
            <Field label={t.role} value={role} {...locked} />
            {(more ?? []).map((f) => (
              <Field
                key={f.name}
                label={f.name}
                value={f.kind === 'DATE' ? plainDay(f.value) : f.value}
                {...locked}
              />
            ))}
          </div>
          <p className="text-muted">
            {manages ? (
              <>
                {t.fixUsers}{' '}
                <Link to="/usuarios" className="text-brand-ink font-semibold">
                  {t.toUsers}
                </Link>
              </>
            ) : personal ? (
              t.fixPersonal
            ) : (
              t.fix
            )}
          </p>
        </>
      )}
    </Box>
  );
}

function Scheme() {
  const scheme = useScheme();
  return (
    <Box title={t.scheme}>
      <div role="group" aria-label={t.scheme} className="flex flex-wrap gap-2">
        {(Object.entries(t.schemes) as [SchemeChoice, string][]).map(([value, label]) => (
          <Button
            key={value}
            look={scheme === value ? 'main' : 'plain'}
            aria-pressed={scheme === value}
            onClick={() => setScheme(value)}
          >
            {scheme === value && <Check aria-hidden="true" className="-ml-1 inline size-5" />}{' '}
            {label}
          </Button>
        ))}
      </div>
    </Box>
  );
}

function Password({ me }: { me: Me }) {
  // Al guardar, el formulario vuelve a empezar en blanco
  const [saved, setSaved] = useState(0);
  return (
    <Box title={texts.change.title}>
      <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
        {saved > 0 && texts.change.done}
      </p>
      <ChangePassword key={saved} me={me} onSaved={() => setSaved((n) => n + 1)} />
    </Box>
  );
}
