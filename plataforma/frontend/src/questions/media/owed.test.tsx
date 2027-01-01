import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { kinds } from '../kinds';
import type { AnyKind } from '../kinds/define';
import { Closed } from '../Player';

afterEach(cleanup);

it('al cerrar la pregunta se dice de dónde salió la imagen de la pista', () => {
  render(
    <Closed
      view={kinds.wordsearch as AnyKind}
      prompt={{ stem: 'Busca', grid: [], clues: [] }}
      result={{
        ...{ state: 'CORRECT', fraction: 1, feedback: [], solution: {}, explanation: '' },
        owed: [
          {
            image: {
              ...{ id: 'i', ratio: 1, author: 'Rosa', license: 'CC_BY' },
              source: 'https://ejemplo.test/Human_heart.jpg',
            },
          },
        ],
      }}
    />,
  );
  expect(screen.getByRole('link', { name: 'fuente' })).toHaveAttribute(
    'href',
    'https://ejemplo.test/Human_heart.jpg',
  );
});
