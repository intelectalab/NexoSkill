import { expect, it } from 'vitest';

import { placeFor } from './place';

it.each([
  ['admin.nexoskill.test', 'platform'],
  ['san-martin.nexoskill.test', 'institution'],
  ['nexoskill.test', 'status'],
  ['localhost', 'status'],
  ['admin.nexoskill.test.otro.com', 'status'],
])('%s abre %s', (host, place) => {
  expect(placeFor(host, 'nexoskill.test')).toBe(place);
});
