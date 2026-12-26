import '@fontsource-variable/baloo-2';
import '@fontsource-variable/playwrite-pe';
import '@fontsource-variable/sofia-sans';
import '@fontsource-variable/sofia-sans-semi-condensed';
import '@fontsource-variable/source-sans-3';
import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { InstitutionPage } from './institution/InstitutionPage';
import { BlogPage } from './landing/BlogPage';
import { LandingPage } from './landing/LandingPage';
import { mainDomain, placeFor } from './place';
import { PlatformApp } from './platform/PlatformApp';
import { setBase } from './router';
import { StatusPage } from './status/StatusPage';
import { PlatformBookPage } from './support/Book';
import { applyNeutral } from './theme/brand';
import { applyScheme } from './theme/scheme';

applyScheme();
// Hasta saber de qué institución es la página, y siempre en el sitio principal
applyNeutral();

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

const pages = {
  landing: LandingPage,
  platform: PlatformApp,
  institution: InstitutionPage,
  status: StatusPage,
  book: PlatformBookPage,
  blog: BlogPage,
};
const { place, base } = placeFor(location.hostname, location.pathname, mainDomain());
setBase(base);
const Page = pages[place];

createRoot(root).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
