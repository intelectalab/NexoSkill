import { useState } from 'react';

import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { useLoad } from '../ui/useLoad';
import { fetchLanding } from './api';
import { LandingView } from './LandingView';
import { texts } from './texts';

/** La entrada a todo NexoSkill: desde aquí cada persona va a su institución. */
export function LandingPage() {
  const [attempt, setAttempt] = useState(0);
  const [landing, error] = useLoad(fetchLanding, String(attempt));

  if (landing)
    return (
      <main className="min-h-dvh">
        <LandingView landing={landing} />
      </main>
    );
  return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6">
      {error === null ? (
        <p role="status">{texts.loading}</p>
      ) : (
        <>
          <Notice>{error}</Notice>
          <Button onClick={() => setAttempt((n) => n + 1)}>{texts.retry}</Button>
        </>
      )}
    </main>
  );
}
