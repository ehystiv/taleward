import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands, type Doc_Deserialize } from '../bindings';
import { itemBuilder, noteBuilder, npcBuilder, spellBuilder, summaryOf } from '../test/builders';
import { descriptionEditor, pasteText } from '../test/editor';
import { installFakeCore } from '../test/fakeCore';
import { renderWithProviders } from '../test/renderWithProviders';
import { renderWithQuery } from '../test/renderWithQuery';
import { MentionChip } from './MentionChip';

vi.mock('../bindings');
vi.mock('@tauri-apps/plugin-dialog');
vi.mock('@tauri-apps/api/path', () => ({
  documentDir: () => Promise.resolve('/docs'),
  join: (...parts: string[]) => Promise.resolve(parts.join('/')),
}));

const lantern = itemBuilder({
  name: 'Lantern of the Drowned',
  body: {
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Burns blue.' }] }],
  },
  data: {
    type: 'item',
    rarity: 'rare',
    value: null,
    weight: null,
    attack: '1d6 fire',
    range: '30 ft',
    attack_bonus: 2,
    in_party_chest: false,
  },
});
const tower = noteBuilder({
  type: 'place',
  name: 'Lantern Tower',
  data: { type: 'place', place_kind: 'standard' },
});
const lanny = npcBuilder({ name: 'Old Lanny' });
const bolt = { ...spellBuilder('spell', { name: 'Fire bolt' }) };
bolt.data = { ...bolt.data, damage: '1d10', range: '120 ft' } as typeof bolt.data;
const chapel = noteBuilder({
  type: 'place',
  name: 'Sunken Chapel',
  data: { type: 'place', place_kind: 'standard' },
  deletedAt: '2026-02-01T00:00:00Z',
});

const mention = (id: string): Doc_Deserialize => ({ type: 'mention', attrs: { id } });
const noteMentioning = (...ids: string[]) =>
  noteBuilder({
    name: 'Harbor',
    body: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: ids.flatMap((id) => [{ type: 'text', text: 'See ' }, mention(id)]),
        },
      ],
    } as never,
  });

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const press = (key: string) => fireEvent.keyDown(descriptionEditor(), { key });

async function openNewNote(entities = [lantern, tower, lanny, bolt, chapel]) {
  installFakeCore({ entities });
  await renderWithProviders('/campaign/notes');
  await screen.findByRole('heading', { name: 'Notes' });
  click('New note');
  fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Draft' } });
}

const optionEls = () => within(screen.getByRole('listbox')).queryAllByRole('option');
const options = () => optionEls().map((o) => o.textContent);

describe('toolbar', () => {
  it.each(['Bold', 'Italic', 'Heading', 'Bullet list', 'Numbered list', 'Quote'])(
    '%s toggles on and off',
    async (name) => {
      await openNewNote();
      pasteText(descriptionEditor(), 'text');
      const button = screen.getByRole('button', { name });

      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(button);
      expect(button).toHaveAttribute('aria-pressed', 'false');
    },
  );
});

describe('@ popup', () => {
  it('lists matches by name, best match first, without trashed entities', async () => {
    await openNewNote();

    pasteText(descriptionEditor(), 'Meet @LAN');

    expect(await screen.findByRole('listbox', { name: 'Link an entity' })).toBeInTheDocument();
    expect(options()).toEqual([
      expect.stringContaining('Lantern of the Drowned'),
      expect.stringContaining('Lantern Tower'),
      expect.stringContaining('Old Lanny'),
    ]);
  });

  it('narrows to a type with the pills and with Tab', async () => {
    await openNewNote();
    pasteText(descriptionEditor(), 'Meet @lan');
    await screen.findByRole('listbox');

    click('Places');
    expect(options()).toEqual([expect.stringContaining('Lantern Tower')]);

    click('All');
    press('Tab');
    expect(screen.getByRole('button', { name: 'NPCs' })).toHaveAttribute('aria-pressed', 'true');
    expect(options()).toEqual([expect.stringContaining('Old Lanny')]);
  });

  it('inserts a chip that stores only the id and saves it', async () => {
    await openNewNote();
    pasteText(descriptionEditor(), 'Meet @lan');
    await screen.findByRole('listbox');

    press('ArrowDown');
    expect(optionEls()[1]).toHaveAttribute('aria-selected', 'true');
    press('Enter');
    click('Save');

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    const body = vi.mocked(commands.createEntity).mock.calls[0]![0].body!;
    expect(JSON.stringify(body)).toContain(
      JSON.stringify({ type: 'mention', attrs: { id: tower.id } }),
    );
  });

  it('opens from the toolbar button right after a word', async () => {
    await openNewNote();
    pasteText(descriptionEditor(), 'Meet');

    click('Link an entity');

    expect(await screen.findByRole('listbox', { name: 'Link an entity' })).toBeInTheDocument();
    expect(descriptionEditor()).toHaveTextContent('Meet @');
  });

  it('closes on Esc without inserting', async () => {
    await openNewNote();
    pasteText(descriptionEditor(), 'Meet @lan');
    await screen.findByRole('listbox');

    press('Escape');

    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(descriptionEditor()).toHaveTextContent('Meet @lan');
  });

  it('does not offer the entity being edited', async () => {
    installFakeCore({ entities: [lantern, tower] });
    await renderWithProviders('/campaign/items');
    await screen.findByRole('heading', { name: 'Items' });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Lantern of the Drowned' }));
    await screen.findByLabelText(/^Name/);

    pasteText(descriptionEditor(), ' @lan');

    await screen.findByRole('listbox');
    expect(options()).toEqual([expect.stringContaining('Lantern Tower')]);
  });
});

describe('mention chip', () => {
  const summaries = (...entities: (typeof lantern)[]) => entities.map(summaryOf);

  it('shows the current name after the target is renamed', async () => {
    installFakeCore({ entities: [lantern] });
    const { queryClient } = renderWithQuery(<MentionChip id={lantern.id} interactive={false} />);
    await screen.findByText('Lantern of the Drowned');

    act(() => {
      queryClient.setQueryData(
        ['entities', 'item'],
        summaries({ ...lantern, name: 'Drowned lamp' }),
      );
    });

    expect(await screen.findByText('Drowned lamp')).toBeInTheDocument();
  });

  it.each([
    ['trashed', chapel.id, 'Sunken Chapel'],
    ['unknown', 'missing-id', 'Unknown entity'],
  ])('renders a %s target struck through and inert', async (_case, id, text) => {
    installFakeCore({ entities: [chapel] });
    renderWithQuery(<MentionChip id={id} interactive />);

    const chip = await screen.findByText(text);

    expect(chip).toHaveClass('line-through');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('quick view', () => {
  it.each([
    ['an item', lantern, ['Item', 'Rare', '1d6 fire', '+2', '30 ft', 'Burns blue.']],
    ['a spell', bolt, ['Weapon or spell', '1d10', '120 ft']],
    ['an NPC', lanny, ['NPC']],
  ])('shows the key facts of %s', async (_case, target, texts) => {
    installFakeCore({ entities: [target, noteMentioning(target.id)] });
    await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Harbor' }));

    fireEvent.click(await screen.findByRole('button', { name: target.name }));

    const popover = await screen.findByRole('dialog', { name: target.name });
    for (const text of texts) expect(await within(popover).findByText(text)).toBeInTheDocument();
  });

  it('opens the entity sheet in its section', async () => {
    installFakeCore({ entities: [lantern, noteMentioning(lantern.id)] });
    const { router } = await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Harbor' }));
    fireEvent.click(await screen.findByRole('button', { name: lantern.name }));

    fireEvent.click(
      within(await screen.findByRole('dialog', { name: lantern.name })).getByRole('button', {
        name: 'Open',
      }),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/campaign/items'));
    expect(await screen.findByRole('dialog', { name: lantern.name })).toBeInTheDocument();
  });
});

describe('description in the form', () => {
  const plain = noteBuilder({
    name: 'Rumours',
    body: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Under the docks.' }] }],
    },
  });

  async function openEdit() {
    installFakeCore({ entities: [plain] });
    await renderWithProviders('/campaign/notes');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Rumours' }));
    await screen.findByLabelText(/^Name/);
  }

  it('loads an existing plain-text description and saves it unchanged', async () => {
    await openEdit();
    expect(descriptionEditor()).toHaveTextContent('Under the docks.');

    click('Save');

    await waitFor(() => expect(commands.updateEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.updateEntity).mock.calls[0]![1].body).toEqual(plain.body);
  });

  it('saves a blank description as null', async () => {
    await openNewNote([]);

    click('Save');

    await waitFor(() => expect(commands.createEntity).toHaveBeenCalled());
    expect(vi.mocked(commands.createEntity).mock.calls[0]![0].body).toBeNull();
  });

  it('asks before discarding an edited description', async () => {
    await openEdit();

    pasteText(descriptionEditor(), ' More.');
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    click('Cancel');

    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});
