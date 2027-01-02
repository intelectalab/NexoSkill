import { ScanQrCode } from 'lucide-react';

import { Link } from '../ui/Link';
import { SCAN_PATH, texts } from './texts';

/** Lleva a marcar con carnés, desde la asistencia de un curso. */
export function ScanButton() {
  return (
    <Link
      to={SCAN_PATH}
      className="border-line bg-surface hover:bg-soft rounded-button flex min-h-11 items-center gap-2 border-2 px-5 font-semibold no-underline"
    >
      <ScanQrCode aria-hidden="true" className="-ml-1 size-5" /> {texts.scan.button}
    </Link>
  );
}
