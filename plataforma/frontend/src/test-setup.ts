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
