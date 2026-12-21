import '@fontsource-variable/gabarito';
import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { StatusPage } from './status/StatusPage';

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

createRoot(root).render(
  <StrictMode>
    <StatusPage />
  </StrictMode>,
);
