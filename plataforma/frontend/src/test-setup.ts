import '@testing-library/jest-dom/vitest';

import { configure } from '@testing-library/react';
import { vi } from 'vitest';

// La primera página de un archivo tarda en cargar si el equipo está ocupado: 1 s no alcanza.
configure({ asyncUtilTimeout: 5_000 });

// jsdom no desplaza la página: sin esto avisa en cada cambio de dirección.
window.scrollTo = () => undefined;

// El editor de textos tiene sus propias pruebas. En las demás pantallas es un campo donde se escribe.
vi.mock('./ui/text/Editor', () => import('./ui/text/EditorStandIn'));

// Lo mismo el editor visual de fórmulas: si no llega, queda el campo de texto. Tiene su propia prueba.
vi.mock('./ui/formula/MathBox', () => {
  throw new Error('Sin editor visual en las pruebas');
});

// Un archivo se envía con XMLHttpRequest, que sí dice cuánto va. En las pruebas llega al mismo `fetch` de mentira.
class Sending {
  upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  status = 0;
  responseText = '';
  private headers: Record<string, string> = {};
  private to: [string, string] = ['', ''];
  private readonly stop = new AbortController();
  open(method: string, url: string) {
    this.to = [method, url];
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  abort() {
    this.stop.abort();
  }
  send(body: FormData) {
    const [method, url] = this.to;
    fetch(url, { method, headers: this.headers, body, signal: this.stop.signal }).then(
      async (response) => {
        this.status = response.status;
        this.responseText = await response.text();
        if (!this.stop.signal.aborted) this.onload?.();
      },
      () => {
        if (!this.stop.signal.aborted) this.onerror?.();
      },
    );
  }
}
// Directo, y no con stubGlobal: las pruebas que retiran sus dobles se llevarían también este
globalThis.XMLHttpRequest = Sending as unknown as typeof XMLHttpRequest;
