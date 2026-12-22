import { Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { type ComponentProps, useState } from 'react';

import { Field } from './Field';
import { passwordTexts as t } from './passwordTexts';

/** La contraseña de quien ingresa, que se puede mirar mientras se escribe. */
export function PasswordField(props: ComponentProps<typeof Field>) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <Field
      icon={LockKeyhole}
      autoComplete="current-password"
      {...props}
      type={visible ? 'text' : 'password'}
      end={
        <button
          type="button"
          aria-label={visible ? t.hide : t.show}
          onClick={() => setVisible(!visible)}
          className="text-muted hover:text-ink grid size-12 place-items-center rounded-xl"
        >
          <Icon aria-hidden="true" className="size-5" />
        </button>
      }
    />
  );
}
