import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type JournalDate } from '../../bindings';
import { journalBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { campaignFixture } from '../../test/fixtures';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const game = (day: number, hour = 0, month = 1, year = 1): JournalDate => ({
  kind: 'game',
  year,
  month,
  day,
  hour,
  minute: 0,
});
async function renderJournal(seed: Parameters<typeof installFakeCore>[0] = {}) {
  const core = installFakeCore(seed);
  await renderWithProviders('/campaign/journal');
  await screen.findByRole('heading', { name: 'Journal' });
  return core;
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** The entry titles of the List view, top to bottom. */
const listTitles = () =>
  within(screen.getByRole('main'))
    .getAllByRole('listitem')
    .map((li) => within(li).getAllByRole('button')[0]!.textContent);

describe('list view', () => {
  it('lists in-game entries by game time, then real-dated entries by date, newest first', async () => {
    await renderJournal({
      entities: [
        journalBuilder({ kind: 'real', date: '2026-01-02' }, { name: 'Real old' }),
        journalBuilder(game(3), { name: 'Game early' }),
        journalBuilder({ kind: 'real', date: '2026-11-21' }, { name: 'Real new' }),
        journalBuilder(game(9, 18), { name: 'Game late' }),
      ],
    });
    await screen.findByRole('button', { name: 'Game late' });

    expect(listTitles()).toEqual(['Game late', 'Game early', 'Real new', 'Real old']);
  });

  it('shows the in-game date from the calendar and the real date in the locale', async () => {
    await renderJournal({
      entities: [
        journalBuilder(game(5, 0, 2), { name: 'In game' }),
        journalBuilder({ kind: 'real', date: '2026-11-21' }, { name: 'In life' }),
      ],
    });

    expect(await screen.findByText('5 February 1')).toBeInTheDocument();
    expect(screen.getByText('Nov 21, 2026')).toBeInTheDocument();
  });

  it('has no card grid, table or manual ordering', async () => {
    await renderJournal({ entities: [journalBuilder(game(1)), journalBuilder(game(2))] });
    await screen.findAllByRole('listitem');

    expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('button', { name: 'Grid view' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Table view' })).not.toBeInTheDocument();
    expect(screen.queryByText('Manual order')).not.toBeInTheDocument();
  });

  it('renders only the visible rows of a long journal', async () => {
    // jsdom has no layout: give the scroll area a 600px viewport and rows 128px tall.
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(128);
    await renderJournal({
      entities: Array.from({ length: 250 }, (_, i) => journalBuilder(game(1 + (i % 28), i))),
    });

    await screen.findByText('250 total');

    expect(screen.getAllByRole('listitem').length).toBeLessThan(40);
  });
});

describe('journal sheet', () => {
  it('shows the date and description of the opened entry', async () => {
    await renderJournal({ entities: [journalBuilder(game(14, 0, 2), { name: 'The bells' })] });

    fireEvent.click(await screen.findByRole('button', { name: 'The bells' }));

    const sheet = await screen.findByRole('dialog', { name: 'The bells' });
    expect(await within(sheet).findByText('14 February 1')).toBeInTheDocument();
  });
});

describe('journal form', () => {
  const savedDate = () => {
    const input = vi.mocked(commands.createEntity).mock.calls[0]![0];
    return input.data.type === 'journal' ? input.data.date : null;
  };

  async function openNewEntry(name: string) {
    await renderJournal();
    click('New journal entry');
    type(/^Name/, name);
  }

  it("defaults a new entry to the campaign's current game time", async () => {
    await openNewEntry('Landfall');

    click('Save');

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(savedDate()).toEqual({ kind: 'game', ...campaignFixture.gameTime });
  });

  it('saves an in-game date edited in the form', async () => {
    await openNewEntry('Landfall');
    type('Day', '9');
    type('Hour', '18');

    click('Save');

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(savedDate()).toEqual({ kind: 'game', ...campaignFixture.gameTime, day: 9, hour: 18 });
  });

  it('saves a real date chosen with the date picker', async () => {
    await openNewEntry('Session 12 prep');
    click('Real');
    type('Real date', '2026-11-21');

    click('Save');

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(savedDate()).toEqual({ kind: 'real', date: '2026-11-21' });
  });

  it('cannot save a real entry without a date', async () => {
    await openNewEntry('Session 12 prep');
    click('Real');
    type('Real date', '');

    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('marks the active date kind as pressed', async () => {
    await openNewEntry('Landfall');

    click('Real');

    expect(screen.getByRole('button', { name: 'Real' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'In-game' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps the stored date when only the name is edited', async () => {
    await renderJournal({ entities: [journalBuilder(game(9, 18, 2), { name: 'Old name' })] });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Old name' }));
    await screen.findByLabelText('Day');
    type(/^Name/, 'New name');

    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    const input = vi.mocked(commands.updateEntity).mock.calls[0]![1];
    expect(input.data).toEqual({ type: 'journal', date: game(9, 18, 2) });
  });
});
