import { useState } from 'react';

import { useSay } from '../template';
import { Button } from '../ui/Button';
import { Check } from '../ui/Check';
import { Notice } from '../ui/Notice';
import { Select } from '../ui/Select';
import { useSubmit } from '../ui/useSubmit';
import { type Scales, scales } from './api';
import { texts } from './texts';

const t = texts.scales;

/** Qué nota reemplaza el sustitutorio y si cada docente puede cambiarlo en su curso. */
export function SubstituteRule({
  data,
  onSaved,
}: {
  data: Scales;
  onSaved: (next: Scales) => void;
}) {
  const say = useSay();
  const [pending, setPending] = useState<Partial<Scales>>({});
  const [saved, setSaved] = useState(false);
  const now = { ...data, ...pending };
  const rule = useSubmit(async () => {
    const { substitute_rule, teachers_set_substitute } = now;
    onSaved(await scales.substitute({ substitute_rule, teachers_set_substitute }));
    setSaved(true);
  });
  const change = (next: Partial<Scales>) => {
    setPending({ ...pending, ...next });
    setSaved(false);
  };
  return (
    <form className="grid gap-4" onSubmit={rule.onSubmit}>
      <Select
        label={texts.weights.rule}
        options={texts.weights.rules}
        value={now.substitute_rule}
        onChange={(e) => change({ substitute_rule: e.target.value as Scales['substitute_rule'] })}
      />
      <Check
        checked={now.teachers_set_substitute}
        onChange={(e) => change({ teachers_set_substitute: e.target.checked })}
      >
        {say(t.teachers)}
      </Check>
      {rule.message && <Notice>{rule.message}</Notice>}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={rule.busy}>
          {texts.save}
        </Button>
        <p role="status" className={saved ? 'text-ok font-semibold' : 'sr-only'}>
          {saved && t.saved}
        </p>
      </div>
    </form>
  );
}
