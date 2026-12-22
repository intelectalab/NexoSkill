import '@fontsource-variable/baloo-2';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/source-sans-3';
import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { InstitutionPage } from './institution/InstitutionPage';
import { placeFor } from './place';
import { PlatformApp } from './platform/PlatformApp';
import { setBase } from './router';
import { StatusPage } from './status/StatusPage';
import { applyScheme } from './theme/scheme';

applyScheme();

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

const pages = { platform: PlatformApp, institution: InstitutionPage, status: StatusPage };
const domain = import.meta.env.VITE_APP_DOMAIN ?? 'nexoskill.localhost';
const { place, base } = placeFor(location.hostname, location.pathname, domain);
setBase(base);
const Page = pages[place];

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
