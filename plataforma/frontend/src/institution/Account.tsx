import { Check } from 'lucide-react';

import { EmailChoice } from '../notices/EmailChoice';
import { texts as moodleTexts } from '../moodle/texts';
import { texts as teacherTexts } from '../teachers/texts';
import { type SchemeChoice, setScheme, useScheme } from '../theme/scheme';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import type { Me } from './api';
import { texts } from './texts';

const t = texts.account;

export function Account({
  me,
  onChangePassword,
  onSignOut,
  onClose,
}: {
  me: Me;
  onChangePassword: () => void;
  onSignOut: () => void;
  onClose: () => void;
}) {
  const scheme = useScheme();

  return (
    <Dialog title={`${me.first_name} ${me.last_name}`.trim()} onClose={onClose}>
      <div className="grid gap-6">
        <p className={`text-muted -mt-3 ${me.guest || me.moodle ? '' : 'break-all'}`}>
          {me.guest
            ? teacherTexts.guestAccount
            : me.moodle
              ? moodleTexts.account
              : [me.email, me.role_name ?? t.roles[me.role]].filter(Boolean).join(' · ')}
        </p>
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">{t.scheme}</legend>
          <div className="flex flex-wrap gap-2">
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
        </fieldset>
        {me.email && <EmailChoice />}
        <div className="border-line grid justify-items-start gap-3 border-t pt-5">
          {!me.guest && !me.moodle && !me.visit && (
            <Button look="plain" onClick={onChangePassword}>
              {texts.home.changePassword}
            </Button>
          )}
          <Button look="plain" onClick={onSignOut}>
            {texts.home.signOut}
          </Button>
        </div>
        <Button look="plain" onClick={onClose}>
          {texts.close}
        </Button>
      </div>
    </Dialog>
  );
}
