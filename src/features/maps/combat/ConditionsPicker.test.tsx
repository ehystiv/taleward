import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { TokenCondition } from '../../../bindings';
import { installFakeCore } from '../../../test/fakeCore';
import { genericSystem } from '../../../test/fixtures';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { ConditionsPicker } from './ConditionsPicker';

vi.mock('../../../bindings');

async function renderPicker(conditions: TokenCondition[] = []) {
  installFakeCore({
    system: {
      ...genericSystem,
      conditions: [
        { key: 'poisoned', label: 'Poisoned', color: 'magenta' },
        { key: 'prone', label: 'Prone', color: 'sage' },
      ],
    },
  });
  const onChange = vi.fn();
  renderWithQuery(
    <ConditionsPicker name="Ogre" conditions={conditions} onChange={onChange} defaultOpen>
      <button>open</button>
    </ConditionsPicker>,
  );
  await screen.findByRole('button', { name: 'Poisoned' });
  return onChange;
}

describe('ConditionsPicker', () => {
  it('turns a system condition on and off', async () => {
    const onChange = await renderPicker();

    fireEvent.click(screen.getByRole('button', { name: 'Poisoned' }));
    expect(onChange).toHaveBeenLastCalledWith([{ key: 'poisoned', label: null, rounds: null }]);

    fireEvent.click(screen.getByRole('button', { name: 'Poisoned' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('sets and clears the rounds of an active condition', async () => {
    const onChange = await renderPicker([{ key: 'prone', label: null, rounds: null }]);
    const rounds = screen.getByLabelText('Rounds of Prone');

    fireEvent.change(rounds, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith([{ key: 'prone', label: null, rounds: 3 }]);

    fireEvent.change(rounds, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith([{ key: 'prone', label: null, rounds: null }]);
  });

  it('adds a custom condition with its own label', async () => {
    const onChange = await renderPicker();

    fireEvent.change(screen.getByLabelText('Custom condition'), { target: { value: 'Hasted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onChange).toHaveBeenLastCalledWith([
      { key: 'custom:hasted', label: 'Hasted', rounds: null },
    ]);
    await waitFor(() => expect(screen.getByLabelText('Custom condition')).toHaveValue(''));
    expect(screen.getByRole('button', { name: 'Hasted' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('ignores a custom label without usable characters', async () => {
    const onChange = await renderPicker();

    fireEvent.change(screen.getByLabelText('Custom condition'), { target: { value: '!!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onChange).not.toHaveBeenCalled();
  });
});
