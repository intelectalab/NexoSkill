import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import '@fontsource-variable/archivo';
import '@fontsource-variable/baloo-2';
import '@fontsource-variable/inter';
import '@fontsource-variable/nunito';
import '@fontsource-variable/playwrite-pe';
import '@fontsource-variable/sofia-sans';
import '@fontsource-variable/sofia-sans-semi-condensed';
import '@fontsource-variable/source-sans-3';
import '@fontsource-variable/work-sans';
import './index.css';

import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';

import { mainDomain, placeFor } from './place';
import { setBase } from './router';
import { applyNeutral } from './theme/brand';
import { applyScheme } from './theme/scheme';
import { applyIcon } from './theme/tab';
import { Transfers } from './ui/Transfers';

applyScheme();
// Hasta saber de qué institución es la página, y siempre en el sitio principal
applyNeutral();

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

// Cada una se baja aparte: quien visita la portada no espera por el aula entera
const pages = {
  landing: () => import('./landing/LandingPage').then((m) => m.LandingPage),
  platform: () => import('./platform/PlatformApp').then((m) => m.PlatformApp),
  institution: () => import('./institution/InstitutionPage').then((m) => m.InstitutionPage),
  question: () => import('./moodle/QuestionFrame').then((m) => m.QuestionFrame),
  status: () => import('./status/StatusPage').then((m) => m.StatusPage),
};
const { place, base } = placeFor(location.hostname, location.pathname, mainDomain());
setBase(base);
// Lo nuestro lleva nuestro nombre; en una institución se espera al suyo
if (place !== 'institution' && place !== 'question') {
  applyIcon('/favicon.svg');
  if (document.title === 'Aula virtual') document.title = 'NexoSkill';
}

// Se dibuja recién con la página en la mano: hasta entonces queda a la vista lo que mandó el servidor
void pages[place]().then((Page) => {
  createRoot(root).render(
    <StrictMode>
      <Suspense>
        <Page />
      </Suspense>
      <Transfers />
    </StrictMode>,
  );
});
