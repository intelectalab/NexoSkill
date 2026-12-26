import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource-variable/archivo';
import '@fontsource-variable/baloo-2';
import '@fontsource-variable/nunito';
import '@fontsource-variable/playwrite-pe';
import '@fontsource-variable/sofia-sans';
import '@fontsource-variable/sofia-sans-semi-condensed';
import '@fontsource-variable/source-sans-3';
import '@fontsource-variable/work-sans';
import './index.css';

import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

import { mainDomain, placeFor } from './place';
import { setBase } from './router';
import { applyNeutral } from './theme/brand';
import { applyScheme } from './theme/scheme';

applyScheme();
// Hasta saber de qué institución es la página, y siempre en el sitio principal
applyNeutral();

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

// Cada una se baja aparte: quien visita la portada no espera por el aula entera
const pages = {
  landing: lazy(() => import('./landing/LandingPage').then((m) => ({ default: m.LandingPage }))),
  platform: lazy(() => import('./platform/PlatformApp').then((m) => ({ default: m.PlatformApp }))),
  institution: lazy(() =>
    import('./institution/InstitutionPage').then((m) => ({ default: m.InstitutionPage })),
  ),
  status: lazy(() => import('./status/StatusPage').then((m) => ({ default: m.StatusPage }))),
  book: lazy(() => import('./support/Book').then((m) => ({ default: m.PlatformBookPage }))),
};
const { place, base } = placeFor(location.hostname, location.pathname, mainDomain());
setBase(base);
const Page = pages[place];

createRoot(root).render(
  <StrictMode>
    <Suspense>
      <Page />
    </Suspense>
  </StrictMode>,
);
