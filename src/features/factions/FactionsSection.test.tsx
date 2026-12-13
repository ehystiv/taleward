import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { factionBuilder, npcBuilder } from '../../test/builders';
import { chooseOption } from '../../test/chooseOption';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

const wardens = factionBuilder({ id: 'wardens', name: 'Lantern Wardens' });
const guild = factionBuilder({ id: 'guild', name: 'Harbor Guild' });
const names = ['Maren Holt', 'Old Lanny', 'Ysolde', 'Brann', 'Tobin Reeve'];
const npcs = names.map((name, i) => npcBuilder({ id: `npc${i}`, name }));

async function renderFactions(seed: Partial<FakeCore> = {}) {
  const core = installFakeCore({ entities: [wardens, guild, ...npcs], ...seed });
  const view = await renderWithProviders('/campaign/factions');
  await screen.findByRole('heading', { name: 'Factions' });
  return { core, ...view };
}

const click = (name: string | RegExp, scope: Pick<typeof screen, 'getByRole'> = screen) =>
  fireEvent.click(scope.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Opens a faction's sheet and waits for its body to load. */
async function openSheet(name: string) {
  fireEvent.click(await screen.findByRole('button', { name }));
  const sheet = await screen.findByRole('dialog', { name });
  await within(sheet).findByRole('region', { name: 'Members' });
  return sheet;
}

describe('factions section', () => {
  it('creates a faction with a motto and a color', async () => {
    await renderFactions();

    click('New faction');
    type(/^Name/, 'The Undertow');
    type('Motto', 'Drown the light.');
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }));
    click('Save');

    expect(await screen.findByRole('button', { name: 'The Undertow' })).toBeInTheDocument();
    expect(commands.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'faction',
        data: { type: 'faction', color: 'rose', motto: 'Drown the light.' },
      }),
    );
  });

  it('shows the motto on the card and keeps the color when editing', async () => {
    const styled = factionBuilder({
      name: 'Styled',
      data: { type: 'faction', color: 'amber', motto: 'Steady as she goes.' },
    });
    await renderFactions({ entities: [styled] });
    expect(screen.getByText('Steady as she goes.')).toBeInTheDocument();

    click('Edit Styled');
    await screen.findByLabelText(/^Name/);
    expect(screen.getByRole('radio', { name: 'Amber' })).toBeChecked();
    type('Motto', 'Full ahead.');
    click('Save');

    await waitFor(() =>
      expect(commands.updateEntity).toHaveBeenCalledWith(
        styled.id,
        expect.objectContaining({
          data: { type: 'faction', color: 'amber', motto: 'Full ahead.' },
        }),
      ),
    );
  });

  it('shows the faction header with its motto', async () => {
    await renderFactions({
      entities: [
        factionBuilder({
          name: 'Styled',
          data: { type: 'faction', color: 'sage', motto: 'No light goes out unseen.' },
        }),
      ],
    });

    const sheet = await openSheet('Styled');

    expect(within(sheet).getByText(/No light goes out unseen/)).toBeInTheDocument();
  });
});

describe('faction members', () => {
  const memberRows = (sheet: HTMLElement) =>
    within(within(sheet).getByRole('region', { name: 'Members' })).getAllByRole('listitem');

  it('builds a faction with 5 members and roles', async () => {
    const { core } = await renderFactions();
    const sheet = await openSheet('Lantern Wardens');

    click('Add existing NPCs', within(sheet));
    const picker = await screen.findByRole('dialog', { name: 'Add members' });
    for (const checkbox of await within(picker).findAllByRole('checkbox'))
      fireEvent.click(checkbox);
    click('Add 5 members', within(picker));
    await waitFor(() => expect(memberRows(sheet)).toHaveLength(5));
    names.forEach((name, i) => {
      const role = within(sheet).getByLabelText(`Role of ${name}`);
      fireEvent.change(role, { target: { value: `Role ${i}` } });
      fireEvent.blur(role);
    });

    await waitFor(() =>
      expect(core.members['wardens']?.map((m) => m.role)).toEqual(names.map((_, i) => `Role ${i}`)),
    );
    expect(within(sheet).getByText('Members · 5')).toBeInTheDocument();
  });

  it('saves a role on Enter and not when it did not change', async () => {
    await renderFactions({ members: { wardens: [{ npcId: 'npc0', role: 'Captain' }] } });
    const sheet = await openSheet('Lantern Wardens');
    const role = await within(sheet).findByLabelText('Role of Maren Holt');

    role.focus();
    fireEvent.blur(role);
    expect(commands.setFactionMemberRole).not.toHaveBeenCalled();

    role.focus();
    fireEvent.change(role, { target: { value: 'Spy' } });
    fireEvent.keyDown(role, { key: 'Enter' });

    await waitFor(() =>
      expect(commands.setFactionMemberRole).toHaveBeenCalledWith('wardens', 'npc0', 'Spy'),
    );
  });

  it('shows a role that arrives with a refetch after the sheet opened', async () => {
    const { core } = await renderFactions({
      members: {
        wardens: [
          { npcId: 'npc0', role: '' },
          { npcId: 'npc1', role: '' },
        ],
      },
    });
    const sheet = await openSheet('Lantern Wardens');
    const other = await within(sheet).findByLabelText('Role of Old Lanny');
    // A save that lands after the sheet read its members.
    core.members['wardens']![0]!.role = 'Captain';

    fireEvent.change(other, { target: { value: 'Spy' } });
    fireEvent.blur(other);

    await waitFor(() =>
      expect(within(sheet).getByLabelText('Role of Maren Holt')).toHaveValue('Captain'),
    );
  });

  it('removes a member', async () => {
    await renderFactions({ members: { wardens: [{ npcId: 'npc0', role: '' }] } });
    const sheet = await openSheet('Lantern Wardens');

    fireEvent.click(
      await within(sheet).findByRole('button', { name: 'Remove Maren Holt from the faction' }),
    );

    await waitFor(() => expect(within(sheet).getByText('Members · 0')).toBeInTheDocument());
    expect(commands.removeFactionMember).toHaveBeenCalledWith('wardens', 'npc0');
  });

  it('opens the NPC sheet from a member name', async () => {
    const { router } = await renderFactions({
      members: { wardens: [{ npcId: 'npc0', role: '' }] },
    });
    const sheet = await openSheet('Lantern Wardens');

    fireEvent.click(await within(sheet).findByRole('button', { name: 'Maren Holt' }));

    expect(await screen.findByRole('dialog', { name: 'Maren Holt' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/campaign/npcs');
  });

  it('creates an NPC directly as a member', async () => {
    await renderFactions({ entities: [wardens] });
    const sheet = await openSheet('Lantern Wardens');

    click('New NPC in faction', within(sheet));
    await screen.findByRole('dialog', { name: 'New NPC' });
    type(/^Name/, 'Fresh Recruit');
    click('Save');

    await waitFor(() => expect(within(sheet).getByText('Members · 1')).toBeInTheDocument());
    expect(commands.createFactionMember).toHaveBeenCalledWith(
      'wardens',
      expect.objectContaining({ type: 'npc', name: 'Fresh Recruit' }),
    );
    expect(commands.createEntity).not.toHaveBeenCalled();
  });

  it('refreshes Referenced by after members change', async () => {
    await renderFactions();
    const sheet = await openSheet('Lantern Wardens');
    await waitFor(() => expect(commands.entityBacklinks).toHaveBeenCalled());
    const before = vi.mocked(commands.entityBacklinks).mock.calls.length;

    click('Add existing NPCs', within(sheet));
    const picker = await screen.findByRole('dialog', { name: 'Add members' });
    fireEvent.click((await within(picker).findAllByRole('checkbox'))[0]!);
    click('Add 1 member', within(picker));

    await waitFor(() =>
      expect(vi.mocked(commands.entityBacklinks).mock.calls.length).toBeGreaterThan(before),
    );
  });
});

describe('member picker', () => {
  async function openPicker(seed: Partial<FakeCore> = {}) {
    await renderFactions(seed);
    const sheet = await openSheet('Lantern Wardens');
    click('Add existing NPCs', within(sheet));
    return screen.findByRole('dialog', { name: 'Add members' });
  }

  it('keeps current members from being selected', async () => {
    const picker = await openPicker({ members: { wardens: [{ npcId: 'npc0', role: '' }] } });

    const member = await within(picker).findByRole('checkbox', { name: /Maren Holt/ });
    fireEvent.click(member);

    expect(member).toHaveAttribute('aria-disabled', 'true');
    expect(member).toHaveAttribute('aria-checked', 'false');
    expect(within(picker).getByText('already a member')).toBeInTheDocument();
    expect(within(picker).getByRole('button', { name: 'Add 0 members' })).toBeDisabled();
  });

  it('filters NPCs by name and toggles the selection', async () => {
    const picker = await openPicker();

    fireEvent.change(within(picker).getByLabelText('Search NPCs'), { target: { value: 'ysol' } });
    const only = within(picker).getByRole('checkbox');
    fireEvent.click(only);
    expect(only).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(only);

    expect(only).toHaveAttribute('aria-checked', 'false');
    expect(within(picker).getAllByRole('checkbox')).toHaveLength(1);
  });

  it('shows a message when no NPC matches', async () => {
    const picker = await openPicker();

    fireEvent.change(within(picker).getByLabelText('Search NPCs'), { target: { value: 'zzz' } });

    expect(within(picker).getByText('No NPCs match your search.')).toBeInTheDocument();
  });

  it('cancels with Esc without adding anyone', async () => {
    const picker = await openPicker();
    fireEvent.click((await within(picker).findAllByRole('checkbox'))[0]!);

    fireEvent.keyDown(picker, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add members' })).toBeNull());
    expect(commands.addFactionMembers).not.toHaveBeenCalled();
  });
});

describe('faction relations', () => {
  const region = (sheet: HTMLElement) =>
    within(within(sheet).getByRole('region', { name: 'Relations' }));

  it('adds a relation that also shows on the other faction', async () => {
    await renderFactions();
    const sheet = await openSheet('Lantern Wardens');

    click('Add relation', within(sheet));
    await chooseOption(region(sheet).getByLabelText('Faction'), 'Harbor Guild');
    await chooseOption(region(sheet).getByLabelText('Relation'), 'Allied');
    click('Add', region(sheet));

    expect(await region(sheet).findByLabelText('Relation with Harbor Guild')).toHaveTextContent(
      'Allied',
    );
    expect(commands.setFactionRelation).toHaveBeenCalledWith('wardens', 'guild', 'allied');

    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const other = await openSheet('Harbor Guild');
    expect(await region(other).findByLabelText('Relation with Lantern Wardens')).toHaveTextContent(
      'Allied',
    );
  });

  it('changes and removes a relation', async () => {
    await renderFactions({ relations: [{ a: 'wardens', b: 'guild', kind: 'neutral' }] });
    const sheet = await openSheet('Lantern Wardens');

    await chooseOption(
      await region(sheet).findByLabelText('Relation with Harbor Guild'),
      'Hostile',
    );
    await waitFor(() =>
      expect(commands.setFactionRelation).toHaveBeenCalledWith('wardens', 'guild', 'hostile'),
    );
    click('Remove relation with Harbor Guild', region(sheet));

    await waitFor(() => expect(region(sheet).getByText('No relations yet.')).toBeInTheDocument());
    expect(commands.setFactionRelation).toHaveBeenLastCalledWith('wardens', 'guild', null);
  });

  it('offers only unrelated other factions and says so when there are none', async () => {
    await renderFactions({ relations: [{ a: 'wardens', b: 'guild', kind: 'allied' }] });
    const sheet = await openSheet('Lantern Wardens');

    click('Add relation', within(sheet));

    expect(await region(sheet).findByText('No other factions to relate to.')).toBeInTheDocument();
  });

  it('closes the add form without changing anything', async () => {
    await renderFactions();
    const sheet = await openSheet('Lantern Wardens');

    click('Add relation', within(sheet));
    click('Cancel', region(sheet));

    expect(region(sheet).getByRole('button', { name: 'Add relation' })).toBeInTheDocument();
    expect(commands.setFactionRelation).not.toHaveBeenCalled();
  });
});
