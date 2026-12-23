import '@testing-library/jest-dom/vitest';

import { configure } from '@testing-library/react';

// La primera página de un archivo tarda en cargar si el equipo está ocupado: 1 s no alcanza.
configure({ asyncUtilTimeout: 5_000 });

// jsdom no desplaza la página: sin esto avisa en cada cambio de dirección.
window.scrollTo = () => undefined;
