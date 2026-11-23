import { fireEvent, render, screen } from '@testing-library/react';
import { NumberField } from './NumberField';

describe('NumberField', () => {
  it.each([
    ['0', false],
    ['-3', false],
    ['12', true],
  ])('reports %s only when accepted: %s', (typed, reported) => {
    const onChange = vi.fn();
    render(
      <label>
        Size
        <NumberField id="size" value={50} onChange={onChange} accept={(n) => n > 0} className="" />
      </label>,
    );

    fireEvent.change(screen.getByLabelText('Size'), { target: { value: typed } });

    expect(onChange).toHaveBeenCalledTimes(reported ? 1 : 0);
  });
});
