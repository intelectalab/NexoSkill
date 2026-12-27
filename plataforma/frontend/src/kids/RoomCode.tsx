import { useState } from 'react';

import { Field } from '../ui/Field';
import { useSubmit } from '../ui/useSubmit';
import { type Faces, kids } from './api';
import { pressable } from './games/parts';
import { texts } from './texts';

const t = texts.faces.code;

/** El código de seis números que muestra la maestra: abre su aula en este equipo. */
export function RoomCode({ onRoom }: { onRoom: (faces: Faces) => void }) {
  const [code, setCode] = useState('');
  const form = useSubmit(async () => onRoom(await kids.authorize(code)));
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-3 text-left">
      <Field
        label={t.label}
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        value={code}
        error={form.fields.code ?? form.message ?? undefined}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        className="text-center text-2xl font-bold tracking-[0.3em]"
      />
      <button
        type="submit"
        disabled={form.busy || code.length !== 6}
        className={`kid-num ${pressable} min-h-12 justify-self-center rounded-full px-6 text-[19px] font-bold [--drop:5px] disabled:opacity-60`}
      >
        {t.open}
      </button>
    </form>
  );
}
