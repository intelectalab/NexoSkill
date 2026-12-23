import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import type { Level } from '../theme/palette';
import { levelNames } from '../theme/levelNames';
import { Card } from './Card';

afterEach(cleanup);

const drawn = (level?: Level) => {
  const { container } = render(
    <Card owner={{ name: 'Uno', ...(level && { level }) }} title="Ingresa">
      <p />
    </Card>,
  );
  const svg = container.querySelector('svg')?.innerHTML ?? '';
  cleanup();
  return svg;
};

it('cada tipo de institución tiene su dibujo, y el equipo el suyo', () => {
  const all = [undefined, ...(Object.keys(levelNames) as Level[])].map(drawn);
  expect(all).toHaveLength(8);
  expect(new Set(all).size).toBe(8);
  expect(all).not.toContain('');
});

it('la foto de la institución reemplaza al dibujo', () => {
  const { container } = render(
    <Card owner={{ name: 'Uno', level: 'SCHOOL', photo: '/foto.webp' }} title="Ingresa">
      <p />
    </Card>,
  );
  expect(container.querySelector('svg')).toBeNull();
  expect(container.querySelector('img')).toHaveAttribute('src', '/foto.webp');
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ingresa');
});
