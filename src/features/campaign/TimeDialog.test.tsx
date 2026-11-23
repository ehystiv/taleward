import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { installFakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { renderWithQuery } from '../../test/renderWithQuery';
import { TimeDialog } from './TimeDialog';

vi.mock('../../bindings');

async function renderDialog(weather = campaignFixture.weather) {
  installFakeCore();
  const campaign = { ...campaignFixture, weather };
  vi.mocked(commands.getCampaign).mockResolvedValue(campaign);
  vi.mocked(commands.setGameTime).mockResolvedValue(campaign);
  vi.mocked(commands.setWeather).mockResolvedValue(campaign);
  const onClose = vi.fn();
  renderWithQuery(<TimeDialog onClose={onClose} />);
  await screen.findByRole('dialog');
  return onClose;
}

const setDay = (value: string) =>
  fireEvent.change(screen.getByLabelText('Day'), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('TimeDialog', () => {
  it('saves the new date and the weather, then closes', async () => {
    const onClose = await renderDialog();

    setDay('3');
    fireEvent.click(screen.getByRole('radio', { name: 'Snow' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: ' deep ' } });
    save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(commands.setGameTime).toHaveBeenCalledWith({ ...campaignFixture.gameTime, day: 3 });
    expect(commands.setWeather).toHaveBeenCalledWith({ kind: 'snow', note: 'deep' });
  });

  it('only sends what changed', async () => {
    const onClose = await renderDialog();

    save();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(commands.setGameTime).not.toHaveBeenCalled();
    expect(commands.setWeather).not.toHaveBeenCalled();
  });

  it('clears the weather when none is chosen', async () => {
    await renderDialog({ kind: 'fog', note: null });

    fireEvent.click(screen.getByRole('radio', { name: 'None' }));
    save();

    await waitFor(() => expect(commands.setWeather).toHaveBeenCalledWith(null));
  });

  it('shows the weekday of the edited date', async () => {
    await renderDialog();

    expect(screen.getByText('Monday')).toBeInTheDocument();
  });

  it('keeps the dialog open when the core rejects the change', async () => {
    const onClose = await renderDialog();
    vi.mocked(commands.setGameTime).mockRejectedValue({ kind: 'InvalidInput', detail: 'bad' });

    setDay('3');
    save();

    await waitFor(() => expect(commands.setGameTime).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape without saving', async () => {
    const onClose = await renderDialog();

    setDay('3');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
    expect(commands.setGameTime).not.toHaveBeenCalled();
  });
});
