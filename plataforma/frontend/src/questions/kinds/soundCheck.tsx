import { Check } from '../../ui/Check';
import { texts } from '../texts';

const t = texts.sound;

/** El sonido de esta actividad. Encendido, salvo que se apague. */
export const SoundCheck = ({
  value,
  onChange,
}: {
  value: boolean | undefined;
  onChange: (next: boolean) => void;
}) => (
  <Check checked={value ?? true} onChange={(e) => onChange(e.target.checked)}>
    <span className="block font-semibold">{t.label}</span>
    <span className="text-muted block">{t.hint}</span>
  </Check>
);
