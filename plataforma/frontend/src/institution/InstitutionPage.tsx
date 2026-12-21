import { useEffect, useState } from 'react';

import { asApiError, request } from '../http';
import { Button } from '../ui/Button';

interface Institution {
  name: string;
  brand_color: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; institution: Institution }
  | { kind: 'missing' | 'suspended' | 'error' };

const texts = {
  loading: 'Abriendo…',
  ready: 'El ingreso para alumnos y docentes estará aquí muy pronto.',
  missing: ['No encontramos esta institución', 'Revisa que la dirección esté bien escrita.'],
  suspended: [
    'El acceso está suspendido',
    'Consulta con tu institución. Tus cursos y notas siguen guardados.',
  ],
  error: ['No pudimos abrir la página', 'Revisa tu conexión y vuelve a intentar.'],
  retry: 'Volver a intentar',
} as const;

function failure(error: unknown): State {
  const { code } = asApiError(error);
  if (code === 'INSTITUTION_NOT_FOUND') return { kind: 'missing' };
  if (code === 'INSTITUTION_SUSPENDED') return { kind: 'suspended' };
  return { kind: 'error' };
}

export function InstitutionPage() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    request<{ data: Institution }>('GET', '/institution', { signal: controller.signal }).then(
      ({ data }) => {
        document.title = data.name;
        setState({ kind: 'ready', institution: data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState(failure(error));
      },
    );
    return () => controller.abort();
  }, [attempt]);

  if (state.kind === 'loading') {
    return (
      <main className="grid min-h-dvh place-items-center p-6">
        <p role="status">{texts.loading}</p>
      </main>
    );
  }

  const ready = state.kind === 'ready';
  const [title, detail] = ready ? [state.institution.name, texts.ready] : texts[state.kind];

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div
        className="border-line bg-surface grid max-w-lg justify-items-start gap-3 rounded-2xl border border-t-8 p-8"
        style={ready ? { borderTopColor: state.institution.brand_color } : undefined}
      >
        <h1 className="text-3xl font-bold text-balance break-words">{title}</h1>
        <p className="text-muted text-lg">{detail}</p>
        {state.kind === 'error' && (
          <Button
            onClick={() => {
              setState({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            {texts.retry}
          </Button>
        )}
      </div>
    </main>
  );
}
