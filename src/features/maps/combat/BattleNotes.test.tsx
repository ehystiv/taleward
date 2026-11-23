import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../../bindings';
import { installFakeCore } from '../../../test/fakeCore';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { BattleNotes } from './BattleNotes';

vi.mock('../../../bindings');

async function renderNotes() {
  installFakeCore({ battleNotes: { m1: 'Pull the lever.' } });
  const view = renderWithQuery(<BattleNotes mapId="m1" textareaRef={null} />);
  const field = await screen.findByLabelText('Battle notes');
  return { ...view, field };
}

describe('BattleNotes', () => {
  afterEach(() => vi.useRealTimers());

  it('loads the saved text and tags it GM only', async () => {
    const { field } = await renderNotes();

    expect(field).toHaveValue('Pull the lever.');
    expect(screen.getByText('GM only')).toBeInTheDocument();
  });

  it('saves once, after typing pauses', async () => {
    const { field } = await renderNotes();
    vi.useFakeTimers({ shouldAdvanceTime: true });

    fireEvent.change(field, { target: { value: 'Pull the lever. Run.' } });
    fireEvent.change(field, { target: { value: 'Pull the lever. Run!' } });
    expect(commands.setBattleNotes).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(600));

    await waitFor(() =>
      expect(commands.setBattleNotes).toHaveBeenCalledWith('m1', 'Pull the lever. Run!'),
    );
    expect(commands.setBattleNotes).toHaveBeenCalledTimes(1);
  });

  it('saves pending text when leaving the map', async () => {
    const { field, unmount } = await renderNotes();

    fireEvent.change(field, { target: { value: 'Quick edit' } });
    unmount();

    await waitFor(() => expect(commands.setBattleNotes).toHaveBeenCalledWith('m1', 'Quick edit'));
  });
});
