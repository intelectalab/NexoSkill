import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { RichText } from '../RichText';
import { problemIn } from './check';
import { readBlocks } from './read';
import { readSite, SitesContext } from './sites';
import { writeBlocks } from './write';

afterEach(cleanup);

it('de lo pegado se toma solo la dirección, y se muestra como pide cada sitio', () => {
  const url = (pasted: string) => readSite(pasted)?.url ?? null;
  expect(
    url(
      '<div onclick="x()"><iframe title="a" src="https://view.genially.com/65a1/mapa" onload="robar()"></iframe></div>',
    ),
  ).toBe('https://view.genially.com/65a1/mapa');
  expect(url('https://www.google.com.pe/maps/place/Plaza+de+Armas/@-12.04,-77.03,17z')).toBe(
    'https://www.google.com/maps?q=Plaza%20de%20Armas&output=embed',
  );
  expect(url('https://drive.google.com/file/d/1AbC/view?usp=sharing')).toBe(
    'https://drive.google.com/file/d/1AbC/preview',
  );
  expect(url('https://docs.google.com/presentation/d/1AbC/edit#slide=1')).toBe(
    'https://docs.google.com/presentation/d/1AbC/embed',
  );
  expect(url('https://docs.google.com/forms/d/e/1AbC/viewform')).toBe(
    'https://docs.google.com/forms/d/e/1AbC/viewform?embedded=true',
  );
  expect(url('https://padlet.com/ana/mi-muro-abc123def456')).toBe(
    'https://padlet.com/embed/abc123def456',
  );
  expect(url('https://colegio.h5p.com/content/1290/edit')).toBe(
    'https://colegio.h5p.com/content/1290/embed',
  );
  expect(url('https://app.wooclap.com/ABCDE')).toBe('https://app.wooclap.com/ABCDE');
});

it('no se deja engañar por una dirección parecida', () => {
  for (const wrong of [
    'http://padlet.com/embed/abc123def456',
    'https://padlet.com.otro.pe/embed/abc123def456',
    'https://padlet.com@otro.pe/embed/abc123def456',
    'https://otro.pe/?u=https://padlet.com/embed/abc123def456',
    'https://otroh5p.com/content/1/embed',
    'https://www.google.com/search?q=mapa',
    'javascript:alert(1)',
  ])
    expect(readSite(wrong)).toBeNull();
});

it('un sitio que no está permitido nunca se abre en la página: queda su enlace', () => {
  const padlet = '[[sitio:https://padlet.com/embed/abc123def456]]';
  const { container, rerender } = render(<RichText text={padlet} />);
  expect(screen.getByTitle('Contenido de Padlet')).toHaveAttribute(
    'src',
    'https://padlet.com/embed/abc123def456',
  );
  rerender(
    <SitesContext value={['MAPS']}>
      <RichText text={padlet} />
    </SitesContext>,
  );
  expect(container.querySelector('iframe')).toBeNull();
  expect(screen.getByRole('link', { name: 'Abrir en Padlet' })).toBeVisible();
  // Escrito a mano en la vista con marcas
  rerender(<RichText text="[[sitio:https://malo.pe/robar]]" />);
  expect(container.querySelector('iframe')).toBeNull();
  expect(screen.getByRole('link', { name: 'Abrir el enlace' })).toHaveAttribute(
    'href',
    'https://malo.pe/robar',
  );
});

it('columnas, avisos, tabla y un sitio pasan por las marcas y vuelven iguales', () => {
  const text = [
    '::: columnas\nUno **fuerte**\n+++\n- a\n- b\n+++\nTres\n:::',
    '::: aviso\nComo siempre\n:::',
    '::: aviso atencion\nOjo con \\(x^2\\)\n:::',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    '[[sitio:https://view.genially.com/65a1]]',
  ].join('\n\n');
  expect(problemIn(text)).toBeNull();
  expect(writeBlocks(readBlocks(text).map((r) => r.block))).toBe(text);
  expect(readBlocks(text).map((r) => ('tone' in r.block ? r.block.tone : r.block.type))).toEqual([
    'columns',
    'warn',
    'bad',
    'table',
    'site',
  ]);
});

it('lo que no se puede leer dice en qué línea está', () => {
  expect(problemIn('Hola\n\n::: aviso\nsin cerrar')).toMatch(/^Línea 3: «::: aviso» se abre/);
  expect(problemIn('::: aviso rojo\nx\n:::')).toMatch(/^Línea 1: «::: aviso rojo» no se conoce/);
  expect(problemIn('a\n:::')).toMatch(/^Línea 2: sobra/);
  expect(problemIn('::: columnas\nuna sola\n:::')).toMatch(/^Línea 1: faltan columnas/);
  expect(problemIn('::: aviso\n::: columnas\n:::\n:::')).toMatch(/^Línea 2: un aviso/);
  expect(problemIn('x\n\n::: aviso\n| a | b |\n| c | d |\n:::')).toMatch(/^Línea 3: .*una tabla/);
  expect(problemIn('![gato](imagen:123)')).toMatch(/^Línea 1: esa imagen/);
  expect(problemIn('```\n::: lo que sea\n```')).toBeNull();
});
