import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import type { Door, Landing } from './api';
import { LandingPage } from './LandingPage';
import { findDoors } from './search';

const door = (name: string): Door => ({
  name,
  url: `https://nexoskill.test/${name.toLowerCase().replace(/\W+/g, '-')}`,
  level: 'SCHOOL',
  brand_color: '#0b6f5a',
  logo: null,
});
const landing = (more: Partial<Landing> = {}): Landing => ({
  title: 'Bienvenidos',
  subtitle: null,
  notice: null,
  color: '#b0124a',
  features_title: null,
  features: [],
  contact_email: null,
  contact_phone: null,
  image: null,
  institutions: [door('Colegio San Martín'), door('Nido Sol')],
  ...more,
});
const serve = (data: Landing) =>
  vi.stubGlobal('fetch', () => Promise.resolve(new Response(JSON.stringify({ data }))));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('lleva a cada institución', async () => {
  serve(landing({ notice: 'Matrícula abierta', contact_phone: '+51 (1) 234-567' }));
  render(<LandingPage />);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Bienvenidos');
  expect(screen.getByRole('link', { name: /Nido Sol/ })).toHaveAttribute(
    'href',
    'https://nexoskill.test/nido-sol',
  );
  expect(screen.getByText('Matrícula abierta')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /234-567/ })).toHaveAttribute('href', 'tel:+511234567');
  // Con pocas no hace falta buscar
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('con muchas instituciones se busca o se piden todas', async () => {
  serve(
    landing({ institutions: Array.from({ length: 12 }, (_, i) => door(`Colegio ${String(i)}`)) }),
  );
  render(<LandingPage />);
  const search = await screen.findByRole('searchbox');
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(8);
  await userEvent.type(search, '8');
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(1);
  await userEvent.type(search, 'x');
  expect(screen.getByRole('status')).toHaveTextContent('Ninguna institución coincide');
  await userEvent.clear(search);
  await userEvent.click(screen.getByRole('button', { name: 'Ver las 12 instituciones' }));
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(12);
});

it('busca sin tildes y en cualquier orden', () => {
  const doors = [door('Colegio San Martín'), door('Nido Ñaña')];
  expect(findDoors(doors, 'MARTIN  colegio')).toHaveLength(1);
  expect(findDoors(doors, 'nana')).toHaveLength(1);
  expect(findDoors(doors, ' ')).toHaveLength(2);
});
