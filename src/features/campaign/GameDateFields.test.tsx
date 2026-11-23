import { fireEvent, screen } from '@testing-library/react';
import { useState } from 'react';
import type { GameTime } from '../../bindings';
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
  it('clamps the day to the new month length', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2' } });

    expect(onChange).toHaveBeenLastCalledWith({ ...start, month: 2, day: 28 });
  });

  it('reports a changed year', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Year'), { target: { value: '50' } });

    expect(onChange).toHaveBeenLastCalledWith({ ...start, year: 50 });
  });

  it('ignores an emptied number field', () => {
    const onChange = vi.fn();
    renderWithQuery(<Harness onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '' } });

    expect(onChange).not.toHaveBeenCalled();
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
