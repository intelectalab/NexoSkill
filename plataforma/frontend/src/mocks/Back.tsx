import { ArrowLeft } from 'lucide-react';

import { Link } from '../ui/Link';
import { texts } from './texts';

export function Back({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="text-brand-ink flex min-h-11 items-center gap-2 justify-self-start font-semibold"
    >
      <ArrowLeft aria-hidden="true" className="size-5" /> {texts.back}
    </Link>
  );
}
