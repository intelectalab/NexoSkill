import { useState } from 'react';

import { Button } from './Button';
import { Check } from './Check';
import { Dialog } from './Dialog';

/** El botón «Columnas» de una lista. */
export function Columns({
  options,
  chosen,
  onChange,
}: {
  /** Clave y nombre de cada una, en su orden. */
  options: [string, string][];
  chosen: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="plain" className="px-4!" onClick={() => setOpen(true)}>
        Columnas
      </Button>
      {open && (
        <Dialog title="Columnas" onClose={() => setOpen(false)}>
          <div className="grid sm:grid-cols-2">
            {options.map(([key, name]) => (
              <Check
                key={key}
                checked={chosen.includes(key)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...chosen, key] : chosen.filter((k) => k !== key))
                }
              >
                {name}
              </Check>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}
