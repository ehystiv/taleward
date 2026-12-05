import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type GameTime } from '../../bindings';
import { eventBuilder, journalBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { chooseOption } from '../../test/chooseOption';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const at = (day: number, hour = 0, month = 1, year = 1): GameTime => ({
  year,
  month,
  day,
  hour,
  minute: 0,
});
const game = (day: number, hour = 0, month = 1) => ({
  kind: 'game' as const,
  ...at(day, hour, month),
});

async function renderTimeline(seed: Parameters<typeof installFakeCore>[0] = {}) {
  installFakeCore(seed);
  await renderWithProviders('/campaign/journal');
  fireEvent.click(await screen.findByRole('button', { name: 'Timeline view' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('list', { name: 'Timeline' }) ?? screen.queryByText(/timeline is empty/),
    ).toBeTruthy(),
  );
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const has = (text: string) => expect.stringContaining(text);

describe('timeline view', () => {
  // The fixture's current game time is 1 January, year 1, 08:00.
  const seeded = () => ({
    entities: [
      journalBuilder(game(2, 0, 2), { name: 'Landfall' }),
      journalBuilder(game(1, 8), { name: 'Dawn' }),
      journalBuilder({ kind: 'real', date: '2026-11-21' }, { name: 'Prep notes' }),
    ],
    events: [
      eventBuilder({ title: 'Festival', kind: 'deadline', gameDate: at(5, 0, 2) }),
      eventBuilder({ title: 'Keep falls', gameDate: at(3, 0, 2, 0) }),
      eventBuilder({ title: 'Debt due', kind: 'deadline', gameDate: at(1, 6) }),
    ],
  });
  const rows = () =>
    within(screen.getByRole('list', { name: 'Timeline' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');

  it('groups by year and month, keeps items at now above the line, and skips real dates', async () => {
    await renderTimeline(seeded());

    expect(rows()).toEqual([
      'Year 0',
      'February',
      has('Keep falls'),
      'Year 1',
      'January',
      has('Debt due'),
      has('Dawn'),
      has('Now · Monday, 1 January 1, 08:00'),
      'February',
      has('Landfall'),
      has('Festival'),
    ]);
  });

  it('shows a translated kind badge on each event', async () => {
    await renderTimeline(seeded());

    expect(screen.getAllByText('Deadline')).toHaveLength(2);
    expect(screen.getByText('History')).toBeInTheDocument();
  });

  it('colors only deadlines before now as overdue', async () => {
    await renderTimeline(seeded());

    expect(screen.getByText('Debt due')).toHaveClass('text-danger');
    expect(screen.getByText('Festival')).not.toHaveClass('text-danger');
    expect(screen.getByText('Keep falls')).not.toHaveClass('text-danger');
  });

  it('opens the sheet of an entry when it is clicked', async () => {
    await renderTimeline(seeded());

    click(/Dawn/);

    expect(await screen.findByRole('dialog', { name: 'Dawn' })).toBeInTheDocument();
  });

  it('explains an empty timeline', async () => {
    await renderTimeline();

    expect(screen.getByText(/The timeline is empty/)).toBeInTheDocument();
  });
});

describe('long timeline', () => {
  it('renders only the visible rows', async () => {
    // jsdom has no layout: give the scroll area a 600px viewport and rows 36px tall.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(36);
    await renderTimeline({
      events: Array.from({ length: 250 }, (_, i) =>
        eventBuilder({ gameDate: at(1 + (i % 28), i) }),
      ),
    });

    expect(screen.getAllByRole('listitem').length).toBeLessThan(60);
  });
});

describe('event dialog', () => {
  it('creates an event at the current game time by default', async () => {
    await renderTimeline();
    click('New event');
    type('Title', 'The tide festival ends');
    await chooseOption(screen.getByLabelText('Kind'), 'Deadline');
    type('Notes', 'Ships may leave again.');

    click('Save');

    await waitFor(() =>
      expect(commands.createEvent).toHaveBeenCalledWith({
        title: 'The tide festival ends',
        kind: 'deadline',
        body: 'Ships may leave again.',
        gameDate: campaignFixture.gameTime,
      }),
    );
    expect(
      await screen.findByRole('button', { name: /The tide festival ends/ }),
    ).toBeInTheDocument();
  });

  it('cannot save without a title', async () => {
    await renderTimeline();
    click('New event');

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('edits an event that was clicked', async () => {
    await renderTimeline({ events: [eventBuilder({ id: 'ev1', title: 'Keep falls' })] });
    click(/Keep falls/);
    type('Title', 'Keep burns');

    click('Save');

    await waitFor(() =>
      expect(commands.updateEvent).toHaveBeenCalledWith(
        'ev1',
        expect.objectContaining({ title: 'Keep burns' }),
      ),
    );
    expect(await screen.findByRole('button', { name: /Keep burns/ })).toBeInTheDocument();
  });

  it('deletes an event after confirming', async () => {
    await renderTimeline({ events: [eventBuilder({ id: 'ev1', title: 'Keep falls' })] });
    click(/Keep falls/);
    click('Delete');

    const confirm = await screen.findByRole('alertdialog');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(commands.deleteEvent).toHaveBeenCalledWith('ev1'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Keep falls/ })).not.toBeInTheDocument(),
    );
  });

  it('offers no Delete for a new event and closes with Cancel', async () => {
    await renderTimeline();
    click('New event');

    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    click('Cancel');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
