import { fireEvent, screen, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { noteBuilder } from '../../test/builders';
import { installFakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';
import { hasModKey, keyName } from './shortcuts';
import { topicForPath, topics } from './topics';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/event', () => ({ listen: () => Promise.resolve(() => {}) }));
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

const topicButton = (name: string) =>
  within(screen.getByRole('navigation', { name: 'Help topics' })).getByRole('button', { name });
const currentTopic = () =>
  within(screen.getByRole('navigation', { name: 'Help topics' })).getByRole('button', {
    current: 'page',
  }).textContent;
const pressF1 = () => {
  const event = new KeyboardEvent('keydown', { key: 'F1', bubbles: true, cancelable: true });
  document.body.dispatchEvent(event);
  return event;
};

describe('topics', () => {
  it('has the ten topics, each with two to five paragraphs', () => {
    expect(topics).toHaveLength(10);
    topics.forEach((topic) => expect(topic.body.length).toBeGreaterThanOrEqual(1));
    topics
      .filter((topic) => topic.id !== 'shortcuts')
      .forEach((topic) => expect(topic.body.length).toBeGreaterThanOrEqual(2));
    topics.forEach((topic) => expect(topic.body.length).toBeLessThanOrEqual(5));
  });

  it.each([
    ['/', 'first-steps'],
    ['/campaign', 'first-steps'],
    ['/campaign/idea', 'first-steps'],
    ['/campaign/npcs', 'sections'],
    ['/campaign/trash', 'sections'],
    ['/campaign/quests', 'quests-factions'],
    ['/campaign/factions', 'quests-factions'],
    ['/campaign/journal', 'time-journal'],
    ['/campaign/map', 'maps'],
    ['/campaign/map/m1', 'maps'],
    ['/campaign/settings/backups', 'backups'],
    ['/campaign/settings/transfer', 'backups'],
    ['/campaign/settings/calendar', 'first-steps'],
  ])('%s opens the %s topic', (path, topic) => {
    expect(topicForPath(path)).toBe(topic);
  });
});

describe('help dialog', () => {
  beforeEach(() => {
    installFakeCore({ entities: [noteBuilder({ name: 'Smuggler tunnels' })] });
  });

  it('opens with F1 on the topic of the screen and cancels the browser default', async () => {
    await renderWithProviders('/campaign/quests');

    const event = pressF1();

    expect(event.defaultPrevented).toBe(true);
    expect(await screen.findByRole('dialog', { name: 'Help' })).toBeInTheDocument();
    expect(currentTopic()).toBe('Quests and factions');
  });

  it('opens from the header button', async () => {
    await renderWithProviders('/campaign/map');

    fireEvent.click(await screen.findByRole('button', { name: 'Help' }));

    expect(await screen.findByRole('dialog', { name: 'Help' })).toBeInTheDocument();
    expect(currentTopic()).toBe('Maps');
  });

  it('opens on First steps from the start screen', async () => {
    vi.mocked(commands.getCampaign).mockResolvedValue(null);
    vi.mocked(commands.listSystems).mockResolvedValue({ systems: [], broken: [] });
    vi.mocked(commands.recentCampaigns).mockResolvedValue([]);
    await renderWithProviders('/');

    fireEvent.click(await screen.findByRole('button', { name: 'Help' }));

    expect(await screen.findByRole('dialog', { name: 'Help' })).toBeInTheDocument();
    expect(currentTopic()).toBe('First steps');
  });

  it('stacks over an open dialog without closing it, and Esc closes help first', async () => {
    await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Smuggler tunnels' }));
    await screen.findByRole('dialog');

    pressF1();
    await screen.findByRole('dialog', { name: 'Help' });
    expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(2);

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Help' }), { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Help' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(1);
  });

  it('a second F1 keeps the topic being read', async () => {
    await renderWithProviders('/campaign');
    pressF1();
    await screen.findByRole('dialog', { name: 'Help' });
    fireEvent.click(topicButton('Combat'));

    pressF1();

    expect(currentTopic()).toBe('Combat');
  });

  it('shows the text of the chosen topic and scrolls it back to the top', async () => {
    await renderWithProviders('/campaign');
    pressF1();
    await screen.findByRole('dialog', { name: 'Help' });
    const article = screen.getByRole('article');
    article.scrollTo = vi.fn();

    fireEvent.click(topicButton('Player Window'));

    expect(within(article).getByRole('heading', { name: 'Player Window' })).toBeInTheDocument();
    expect(article.scrollTo).toHaveBeenCalledWith({ top: 0 });
  });

  it.each([
    ['ArrowDown', 'Sections and folders'],
    ['ArrowUp', 'Shortcuts'],
  ])('%s on the first topic moves to %s', async (key, expected) => {
    await renderWithProviders('/campaign');
    pressF1();
    await screen.findByRole('dialog', { name: 'Help' });

    fireEvent.keyDown(topicButton('First steps'), { key });

    expect(currentTopic()).toBe(expected);
    expect(topicButton(expected)).toHaveFocus();
  });

  it('lists the shortcut tables in the Shortcuts topic', async () => {
    await renderWithProviders('/campaign');
    pressF1();
    await screen.findByRole('dialog', { name: 'Help' });

    fireEvent.click(topicButton('Shortcuts'));

    expect(screen.getByRole('table', { name: 'Everywhere' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'On a map' })).toBeInTheDocument();
  });
});

describe('key names', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['MacIntel', '⌘', { metaKey: true }, { ctrlKey: true }],
    ['Win32', 'Ctrl', { ctrlKey: true }, { metaKey: true }],
  ])('on %s the modifier is %s', (platform, name, accepted, ignored) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);

    expect(keyName('Mod')).toBe(name);
    expect(hasModKey(new KeyboardEvent('keydown', accepted))).toBe(true);
    expect(hasModKey(new KeyboardEvent('keydown', ignored))).toBe(false);
  });
});
