import { useState } from 'react';

import { Dialog } from '../ui/Dialog';
import { RichText } from '../ui/RichText';
import { TextFiles } from '../ui/text/place';
import { useLoad } from '../ui/useLoad';
import { web } from './api';
import { texts } from './texts';

const ALL = ['terms', 'privacy'] as const;

/** Con la página pública apagada, sus términos y su privacidad se siguen leyendo desde el ingreso. */
export function Legal() {
  const [legal] = useLoad(web.legal, 'web');
  const [reading, setReading] = useState<(typeof ALL)[number] | null>(null);
  return (
    <>
      {ALL.map(
        (which) =>
          legal?.[which] && (
            <button
              key={which}
              type="button"
              onClick={() => setReading(which)}
              className="min-h-11 justify-self-start font-semibold underline"
            >
              {texts.whole[which]}
            </button>
          ),
      )}
      {reading && (
        <Dialog title={texts.whole[reading]} size="full" onClose={() => setReading(null)}>
          <TextFiles value="/api/v1/web/files/">
            <RichText text={legal?.[reading] ?? ''} />
          </TextFiles>
        </Dialog>
      )}
    </>
  );
}
