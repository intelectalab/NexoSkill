import type { LucideIcon } from 'lucide-react';

import { Link } from '../ui/Link';

export function Tile({
  icon: Icon,
  title,
  detail,
  path,
}: {
  icon: LucideIcon;
  title: string;
  detail: string;
  path: string;
}) {
  return (
    <Link
      to={path}
      className="border-line bg-surface hover:border-brand-ink grid content-start gap-2 rounded-2xl border-2 p-5 no-underline"
    >
      <Icon aria-hidden="true" className="text-brand-ink size-7" />
      <span className="text-xl font-bold">{title}</span>
      <span className="text-muted">{detail}</span>
    </Link>
  );
}
