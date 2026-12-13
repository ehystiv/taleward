import { fireEvent, screen, waitFor } from '@testing-library/react';
import { commands } from '../../bindings';
import { installFakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { renderWithQuery } from '../../test/renderWithQuery';
import { CalendarPage } from './CalendarPage';

vi.mock('../../bindings');

async function renderPage() {
  installFakeCore();
  vi.mocked(commands.setCalendar).mockResolvedValue(campaignFixture);
  renderWithQuery(<CalendarPage />);
  await screen.findByLabelText('Month 1 name');
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('CalendarPage', () => {
  it('summarizes months and days a year', async () => {
    await renderPage();

    expect(screen.getByText('2 months · 59 days a year')).toBeInTheDocument();
  });

  it('saves the edited calendar', async () => {
    await renderPage();

    type('Days in January', '30');
    type('Month 1 name', ' Frostmoon ');
    fireEvent.click(screen.getByRole('button', { name: 'Add weekday' }));
    type('Weekday 2 name', 'Tuesday');
    fireEvent.click(screen.getByRole('button', { name: 'Move February up' }));
    type('Epoch year', '1400');
    save();

    await waitFor(() =>
      expect(commands.setCalendar).toHaveBeenCalledWith({
        months: [
          { name: 'February', days: 28 },
          { name: 'Frostmoon', days: 30 },
        ],
        weekdays: ['Monday', 'Tuesday'],
        epochYear: 1400,
      }),
    );
  });

  it('keeps at least one month', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Remove February' }));

    expect(screen.getByRole('button', { name: 'Remove January' })).toBeDisabled();
  });

  it.each([
    ['a month name', 'Month 1 name', ''],
    ['a weekday name', 'Weekday 1 name', '  '],
    ['month days', 'Days in January', '0'],
  ])('blocks saving with an empty %s', async (_what, label, value) => {
    await renderPage();

    type(label, value);

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('replaces the lists with the Gregorian preset only after confirming', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Gregorian calendar (preset)' }));
    expect(screen.queryByLabelText('Month 3 name')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));

    expect(screen.getByLabelText('Month 12 name')).toHaveValue('December');
    expect(screen.getByLabelText('Weekday 7 name')).toHaveValue('Sunday');
    expect(screen.getByText('12 months · 365 days a year')).toBeInTheDocument();
  });

  it('keeps the lists when the preset is cancelled', async () => {
    await renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'Gregorian calendar (preset)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByLabelText('Month 3 name')).not.toBeInTheDocument();
  });
});
