import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { addressFor } from './address';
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

// jsdom no abre ventanas
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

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
});

it('con muchas instituciones se busca al iniciar sesión', async () => {
  serve(
    landing({ institutions: Array.from({ length: 12 }, (_, i) => door(`Colegio ${String(i)}`)) }),
  );
  render(<LandingPage />);
  const more = await screen.findByRole('button', { name: 'Ver las 12 instituciones' });
  expect(screen.getAllByRole('link', { name: /Colegio/ })).toHaveLength(8);
  await userEvent.click(more);
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getAllByRole('link')).toHaveLength(6);
  expect(dialog.getByRole('status')).toHaveTextContent('Hay 6 más');
  await userEvent.type(dialog.getByRole('searchbox'), '11');
  expect(dialog.getByRole('link', { name: /Colegio 11/ })).toHaveAttribute(
    'href',
    'https://nexoskill.test/colegio-11',
  );
});

it('la que no figura entra con su dirección', async () => {
  serve(landing());
  render(<LandingPage />);
  await userEvent.click(await screen.findByRole('button', { name: 'Mi institución no aparece' }));
  const dialog = within(screen.getByRole('dialog'));
  await userEvent.type(dialog.getByRole('searchbox'), 'instituto-sur');
  expect(dialog.getByRole('button', { name: 'Abrir esa dirección' })).toBeInTheDocument();
  await userEvent.type(dialog.getByRole('searchbox'), ' ñ');
  expect(dialog.queryByRole('button', { name: 'Abrir esa dirección' })).toBeNull();
  expect(dialog.getByRole('status')).toHaveTextContent('Ninguna institución coincide');
});

it('entiende la dirección como la hayan copiado', () => {
  const open = `${location.protocol}//nexoskill.localhost${location.port && `:${location.port}`}/mi-colegio`;
  for (const typed of [
    'mi-colegio',
    ' Mi-Colegio/ ',
    'https://nexoskill.localhost/mi-colegio/cursos?x=1',
    'mi-colegio.nexoskill.localhost:5180',
  ])
    expect(addressFor(typed)).toBe(open);
  for (const typed of [
    '',
    'ab',
    'admin',
    'mi colegio',
    'https://otro.test/mi-colegio',
    'otro.test',
  ])
    expect(addressFor(typed)).toBeNull();
});

it('busca sin tildes y en cualquier orden', () => {
  const doors = [door('Colegio San Martín'), door('Nido Ñaña')];
  expect(findDoors(doors, 'MARTIN  colegio')).toHaveLength(1);
  expect(findDoors(doors, 'nana')).toHaveLength(1);
  expect(findDoors(doors, ' ')).toHaveLength(2);
});
