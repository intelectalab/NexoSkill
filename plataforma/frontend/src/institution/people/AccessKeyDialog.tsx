import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import type { AccessKey } from '../api';
import { texts } from '../texts';

const t = texts.key;

export function AccessKeyDialog({ access, onClose }: { access: AccessKey; onClose: () => void }) {
  return (
    <Dialog title={t.title} onClose={onClose}>
      <div className="grid gap-5">
        <p className="font-semibold">{access.name}</p>
        <dl className="bg-page grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl p-4 text-xl">
          <dt>{t.code}</dt>
          <dd className="font-bold break-all">{access.code}</dd>
          <dt>{t.key}</dt>
          <dd className="font-bold tracking-wider">{access.key}</dd>
        </dl>
        <p>{t.detail}</p>
        <Button onClick={onClose}>{texts.close}</Button>
      </div>
    </Dialog>
  );
}
