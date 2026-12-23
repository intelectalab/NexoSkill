import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';

import { Formula } from './Formula';
import { FormulaField } from './FormulaField';
import { readLine } from './readFormula';
import { RichText, WithFormulas } from './RichText';

afterEach(cleanup);

const drawn = (text: string) => render(<Formula text={text} />).container.innerHTML;

it('dibuja la fórmula como se escribe en la pizarra', () => {
  expect(drawn('2*x^2/3')).toContain('<mfrac><mrow><mrow><mn>2</mn><msup>');
  expect(drawn('(x+1)/(x-1)')).not.toContain('(');
  expect(drawn('sqrt(x)')).toContain('<msqrt><mi>x</mi></msqrt>');
  expect(drawn('3*4')).toContain('<mo>·</mo>');
  expect(drawn('3*x = 15')).toContain(
    '<mrow><mn>3</mn><mi>x</mi></mrow><mo>=</mo><mn>15</mn></math>',
  );
  expect(drawn('x = 2 o x = 3')).toContain('<mtext>');
  expect(readLine('abc + xsin(x)')).not.toBeNull();
  expect(drawn("y'' - 3*y' = 0")).toContain('<msup><mi>y</mi><mo>′′</mo></msup>');
  expect(drawn('exp(-2t)')).toContain('<msup><mrow><mi>e</mi>');
});

it('lo que no es una fórmula se ve como se escribió', () => {
  for (const text of [
    'x = ',
    '2+',
    '(x',
    '<img src=x>',
    'área',
    'integral de x^2',
    'x ^ ^ 2',
    '('.repeat(50),
  ]) {
    expect(readLine(text), text).toBeNull();
    cleanup();
    expect(render(<Formula text={text} />).container.textContent).toBe(text);
  }
});

it('en los textos, una fórmula va entre comillas invertidas', () => {
  const { container } = render(<RichText text="Halla `x^2` si *x* es **3**" />);
  expect(container.querySelector('math msup')).not.toBeNull();
  expect(container.querySelector('strong')?.textContent).toBe('3');
  cleanup();
  const list = render(<WithFormulas text="Suma `x^2` y `{a} + 1`" />).container;
  expect(list.querySelectorAll('math')).toHaveLength(1);
  expect(list.textContent).toBe('Suma x2 y {a} + 1');
});

it('los botones escriben donde está el cursor y encierran lo seleccionado', async () => {
  const user = userEvent.setup();
  function Test() {
    const [value, setValue] = useState('x+1');
    return <FormulaField label="Fórmula" value={value} onValue={setValue} />;
  }
  render(<Test />);
  const input = screen.getByRole<HTMLInputElement>('textbox');
  input.focus();
  input.setSelectionRange(0, 3);
  await user.click(screen.getByRole('button', { name: 'Raíz cuadrada' }));
  expect(input).toHaveValue('sqrt(x+1)');
  await user.click(screen.getByRole('button', { name: 'Más símbolos' }));
  await user.click(screen.getByRole('button', { name: 'Pi' }));
  expect(input.value).toContain('pi');
});
