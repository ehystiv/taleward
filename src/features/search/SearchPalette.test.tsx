import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type SearchHit_Serialize } from '../../bindings';
import { noteBuilder, npcBuilder, placeBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { useSearchStore } from './search-store';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

const hit = (overrides: Partial<SearchHit_Serialize>): SearchHit_Serialize => ({
  id: 'x',
  type: 'note',
  name: 'Name',
  imageAssetId: null,
  snippet: '',
  ...overrides,
});

// Ranked best first, so the visual (grouped) order differs from the rank order.
const hits = [
  hit({ id: 'n1', type: 'note', name: 'Session recap', snippet: 'nearly drowned' }),
  hit({ id: 'c1', type: 'npc', name: 'Maren Holt', snippet: '' }),
  hit({ id: 'p1', type: 'place', name: 'Port Hallow', snippet: 'a drowned city' }),
];

async function setup(found: SearchHit_Serialize[] = hits) {
  installFakeCore({
    entities: [
      noteBuilder({ id: 'n1', name: 'Session recap' }),
      npcBuilder({ id: 'c1', name: 'Maren Holt' }),
      placeBuilder({ id: 'p1', name: 'Port Hallow' }),
    ],
  });
  vi.mocked(commands.searchEntities).mockResolvedValue(found);
  return renderWithProviders('/campaign');
}

const openFromButton = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Search everything' }));

const search = (text: string) =>
  fireEvent.change(screen.getByRole('combobox', { name: 'Search everything' }), {
    target: { value: text },
  });

const press = (key: string) => fireEvent.keyDown(screen.getByRole('combobox'), { key });

beforeEach(() => useSearchStore.setState({ open: false }));
afterEach(() => vi.restoreAllMocks());

describe('global search palette', () => {
  it.each([
    ['Win32', { ctrlKey: true }],
    ['MacIntel', { metaKey: true }],
  ])('opens with the shortcut on %s', async (platform, modifier) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    await setup();

    fireEvent.keyDown(document.body, { key: 'k', ...modifier });

    expect(await screen.findByRole('combobox', { name: 'Search everything' })).toHaveFocus();
  });

  it('opens from the header button and closes with Esc, returning focus to it', async () => {
    await setup();
    const button = screen.getByRole('button', { name: 'Search everything' });

    button.focus();
    fireEvent.click(button);
    press('Escape');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('shows a hint until something is typed', async () => {
    await setup();

    openFromButton();

    expect(
      screen.getByText('Search names and descriptions across the campaign'),
    ).toBeInTheDocument();
  });

  it('says so when nothing matches', async () => {
    await setup([]);
    openFromButton();

    search('zzz');

    expect(await screen.findByText('No matches')).toBeInTheDocument();
  });

  it('groups results by type and highlights the matching passage', async () => {
    await setup();
    openFromButton();

    search('drown');

    const groups = await screen.findAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['NPCs', 'Places', 'Notes']);
    expect(screen.getByText('3 results')).toBeInTheDocument();
    const marks = within(screen.getByRole('listbox')).getAllByText('drown');
    expect(marks.map((m) => m.tagName)).toEqual(['MARK', 'MARK']);
  });

  it('moves through the groups in visual order, clamping at the ends, and opens with Enter', async () => {
    const { router } = await setup();
    openFromButton();
    search('drown');
    const input = screen.getByRole('combobox');
    await screen.findAllByRole('option');
    expect(input).toHaveAttribute('aria-activedescendant', 'search-hit-c1');

    press('ArrowUp');
    press('ArrowDown');
    expect(input).toHaveAttribute('aria-activedescendant', 'search-hit-p1');
    press('ArrowDown');
    press('ArrowDown');
    expect(input).toHaveAttribute('aria-activedescendant', 'search-hit-n1');
    press('Enter');

    expect(await screen.findByRole('dialog', { name: 'Session recap' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/notes');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('opens a result on click and starts empty when reopened', async () => {
    const { router } = await setup();
    openFromButton();
    search('drown');

    fireEvent.click(await screen.findByRole('option', { name: /Port Hallow/ }));

    expect(await screen.findByRole('dialog', { name: 'Port Hallow' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/places');
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Port Hallow' }), { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('combobox')).toHaveValue('');
  });

  it('keeps the palette open for a result whose type has no screen yet', async () => {
    const { router } = await setup([hit({ id: 'q1', type: 'journal', name: 'The Lantern Oath' })]);
    openFromButton();
    search('lantern');

    fireEvent.click(await screen.findByRole('option', { name: /Lantern Oath/ }));

    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign');
  });
});
