import type { EditorProps } from './Editor';

/** Solo para las pruebas de otras pantallas: escribe el texto con sus marcas, sin abrir el editor de verdad. */
export default function EditorStandIn(p: EditorProps) {
  return (
    <textarea
      aria-labelledby={p.labelledBy}
      aria-describedby={p.describedBy}
      aria-invalid={p.invalid || undefined}
      value={p.value}
      disabled={p.disabled}
      maxLength={p.maxLength}
      onChange={(e) => p.onChange(e.target.value)}
    />
  );
}
