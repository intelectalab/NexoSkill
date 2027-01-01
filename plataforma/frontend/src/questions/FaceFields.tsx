import { useEffect, useState } from 'react';

import { questions } from './api';
import { type Face, lookOf } from './presentation';
import { LayoutPicker, StylePicker } from './StylePicker';
import { texts } from './texts';

const t = texts.face;

/** Cómo se ven las opciones: la maqueta y el estilo. No cambia ni la corrección ni los puntos. */
export function FaceFields({
  courseId,
  picked,
  value,
  onChange,
  errors = {},
}: {
  courseId: string;
  /** Las elegidas, para avisar si no les cabe la maqueta. */
  picked: { id: string; kind: string }[];
  value: Face;
  onChange: (next: Partial<Face>) => void;
  errors?: { layout?: string | undefined; style?: string | undefined };
}) {
  const forced = value.layout === 'GRID' || value.layout === 'TILES';
  const ids = picked.filter((q) => q.kind === 'single' || q.kind === 'multi').map((q) => q.id);
  const long = useLong(courseId, forced ? ids : []);
  return (
    <div className="grid gap-4">
      <StylePicker
        value={value.style}
        layout={value.layout}
        onChange={(style) => onChange({ style })}
        error={errors.style}
      />
      <LayoutPicker
        value={value.layout}
        style={value.style}
        onChange={(layout) => onChange({ layout })}
        error={errors.layout}
      />
      <p role="status" className="text-warn font-semibold empty:hidden">
        {long > 0 && t.long(long)}
      </p>
    </div>
  );
}

/** Cuántas llevan opciones que no caben en una ficha. Si no se puede saber, no se avisa. */
function useLong(courseId: string, ids: string[]): number {
  const key = ids.slice(0, 100).join();
  const [found, setFound] = useState({ key: '', long: 0 });
  useEffect(() => {
    if (key === '') return;
    const controller = new AbortController();
    questions.options(courseId, key.split(','), controller.signal).then(
      (all) => {
        if (controller.signal.aborted) return;
        setFound({ key, long: all.filter((q) => lookOf(q.kind, q) === 'LIST').length });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [courseId, key]);
  return found.key === key ? found.long : 0;
}
