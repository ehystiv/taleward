import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import type { GameTime } from '../../bindings';
import { chooseOption } from '../../test/chooseOption';
import { campaignFixture } from '../../test/fixtures';
import { renderWithQuery } from '../../test/renderWithQuery';
import { GameDateFields } from './GameDateFields';

const start: GameTime = { year: 5, month: 1, day: 31, hour: 9, minute: 30 };

function Harness({ withTime, onChange }: { withTime?: boolean; onChange: (v: GameTime) => void }) {
  const [value, setValue] = useState(start);
  return (
    <GameDateFields
      idPrefix="t"
      calendar={campaignFixture.calendar}
      value={value}
      withTime={withTime}
      onChange={(v) => {
        setValue(v);
        onChange(v);
      }}
    />
  );
}

describe('GameDateFields', () => {
  it('clamps the day to the new month length', async () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);

    await chooseOption(screen.getByLabelText('Month'), 'February');

    expect(onChange).toHaveBeenLastCalledWith({ ...start, month: 2, day: 28 });
  });

  it('reports a changed year', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '50' } });

    expect(onChange).toHaveBeenLastCalledWith({ ...start, year: 50 });
  });

  it('lets a number field be cleared and retyped', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);
    const day = screen.getByLabelText('Day');

    fireEvent.change(day, { target: { value: '' } });
    expect(day).toHaveValue(null);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(day, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith({ ...start, day: 3 });
  });

  it('shows the current value again when an emptied field loses focus', () => {
    renderWithQuery(<Harness onChange={vi.fn()} />);
    const day = screen.getByLabelText('Day');

    fireEvent.change(day, { target: { value: '' } });
    fireEvent.blur(day);

    expect(day).toHaveValue(start.day);
  });

  it.each([
    [false, 0],
    [true, 1],
  ])('with time %s shows hour and minute: %s', (withTime, count) => {
    renderWithQuery(<Harness withTime={withTime} onChange={vi.fn()} />);

    expect(screen.queryAllByLabelText('Hour')).toHaveLength(count);
    expect(screen.queryAllByLabelText('Minute')).toHaveLength(count);
  });

  it('reports a changed hour', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness withTime onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Hour'), { target: { value: '21' } });

    expect(onChange).toHaveBeenLastCalledWith({ ...start, hour: 21 });
  });
});
