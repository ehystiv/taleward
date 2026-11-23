import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands, type Campaign_Serialize } from '../../bindings';
import { installFakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { renderWithQuery } from '../../test/renderWithQuery';
import { TimeControls } from './TimeControls';

vi.mock('../../bindings');

const rainy = { ...campaignFixture, weather: { kind: 'rain' as const, note: 'cold drizzle' } };

async function renderControls(campaign: Campaign_Serialize = rainy) {
  installFakeCore();
  vi.mocked(commands.getCampaign).mockResolvedValue(campaign);
  vi.mocked(commands.advanceTime).mockResolvedValue(campaign);
  renderWithQuery(<TimeControls />);
  return screen.findByRole('button', { name: 'Change date, time and weather' });
}

describe('TimeControls', () => {
  it('shows weekday, date, time and weather with its note as tooltip', async () => {
    const button = await renderControls();

    expect(button).toHaveTextContent('Monday, 1 January 1, 08:00');
    expect(button).toHaveTextContent('Rain');
    expect(screen.getByTitle('cold drizzle')).toBeInTheDocument();
  });

  it('hides the weather when it is none', async () => {
    const button = await renderControls({
      ...campaignFixture,
      weather: { kind: 'none', note: null },
    });

    expect(button).not.toHaveTextContent('None');
  });

  it.each([
    ['Advance 1 hour', 60],
    ['Advance 1 day', 1440],
  ])('%s advances the game time by %i minutes', async (name, minutes) => {
    await renderControls();

    fireEvent.click(screen.getByRole('button', { name }));

    await waitFor(() => expect(commands.advanceTime).toHaveBeenCalledWith(minutes));
  });

  it('opens the time dialog', async () => {
    const button = await renderControls();

    fireEvent.click(button);

    expect(
      await screen.findByRole('dialog', { name: 'Date, time and weather' }),
    ).toBeInTheDocument();
  });
});
