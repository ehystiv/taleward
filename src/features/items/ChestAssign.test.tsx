import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../bindings';
import { itemBuilder, npcBuilder } from '../../test/builders';
import { campaignFixture } from '../../test/fixtures';
import { installFakeCore, type FakeCore } from '../../test/fakeCore';
import { renderWithProviders } from '../../test/renderWithProviders';

vi.mock('../../bindings');
vi.mock('@tauri-apps/plugin-dialog');

type Seed = ReturnType<typeof itemBuilder>;

const item = (name: string, data: Record<string, unknown> = {}): Seed => {
  const base = itemBuilder({ name });
  return { ...base, data: { ...base.data, rarity: null, ...data } as Seed['data'] };
};

async function renderItems(entities: Seed[], seed: Partial<FakeCore> = {}) {
  const npcs = [npcBuilder({ id: 'maren', name: 'Maren Holt' }), npcBuilder({ id: 'sera' })];
  const core = installFakeCore({ entities: [...entities, ...npcs], ...seed });
  await renderWithProviders('/campaign/items');
  await screen.findByRole('heading', { name: 'Items' });
  return core;
}

const chestTab = () => screen.getByRole('tab', { name: /^Party chest/ });

async function openMenu(name: string) {
  fireEvent.keyDown(await screen.findByRole('button', { name: `Assign ${name}` }), {
    key: 'Enter',
  });
  return screen.findByRole('menu');
}

const choose = async (menu: HTMLElement, name: string | RegExp) =>
  fireEvent.click(await within(menu).findByRole('menuitem', { name }));

describe('party chest tabs', () => {
  it('counts items in both tabs and summarizes the chest', async () => {
    await renderItems([
      item('Lantern', { in_party_chest: true, value: 400, weight: 10.5 }),
      item('Rope', { in_party_chest: true, value: 12, weight: 8 }),
      item('Rock', { in_party_chest: true }),
      item('Sword'),
    ]);
    await screen.findByText('Sword');

    expect(screen.getByRole('tab', { name: /^All items/ })).toHaveTextContent('4');
    expect(chestTab()).toHaveTextContent('3');

    fireEvent.click(chestTab());

    expect(screen.queryByText('Sword')).not.toBeInTheDocument();
    expect(screen.getByText('412 gp')).toBeInTheDocument();
    expect(screen.getByText('18.5')).toBeInTheDocument();
    expect(screen.getByText('1 item has no value')).toBeInTheDocument();
  });

  it('marks chest items on the card and in the sheet', async () => {
    await renderItems([item('Lantern', { in_party_chest: true }), item('Sword')]);
    await screen.findByText('Sword');

    expect(screen.getAllByText('Party chest')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Lantern' }));
    const sheet = await screen.findByRole('dialog', { name: 'Lantern' });

    expect(await within(sheet).findByText('Party chest')).toBeInTheDocument();
  });
});

describe('chest summary', () => {
  it('totals the whole chest whatever the search hides', async () => {
    await renderItems([
      item('Lantern', { in_party_chest: true, value: 400, weight: 10 }),
      item('Rope', { in_party_chest: true, value: 12, weight: 8 }),
    ]);
    fireEvent.click(await screen.findByRole('tab', { name: /^Party chest/ }));
    fireEvent.change(screen.getByLabelText('Search Items'), { target: { value: 'rope' } });

    expect(screen.queryByRole('button', { name: 'Lantern' })).not.toBeInTheDocument();
    expect(screen.getByText('412 gp')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();
  });
});

describe('campaign currency', () => {
  it('labels values on the card, in the sheet and in the form', async () => {
    await renderItems([item('Lantern', { value: 40 })], {
      campaign: { ...campaignFixture, currency: 'crowns' },
    });

    expect(await screen.findByText('Value 40 crowns · Weight —')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Lantern' }));
    expect(await screen.findByLabelText('Value (crowns)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Lantern' }));

    const sheet = await screen.findByRole('dialog', { name: 'Lantern' });
    expect(await within(sheet).findByText('40 crowns')).toBeInTheDocument();
  });
});

describe('assign menu', () => {
  it('sits in the card action row and opens no sheet', async () => {
    await renderItems([item('Lantern')]);

    const row = (await screen.findByRole('button', { name: 'Edit Lantern' })).parentElement;
    expect(row).toContainElement(screen.getByRole('button', { name: 'Assign Lantern' }));

    const menu = await openMenu('Lantern');

    expect(menu).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['in the table', () => fireEvent.click(screen.getByRole('button', { name: 'Table view' }))],
    ['in the sheet', () => fireEvent.click(screen.getByRole('button', { name: 'Lantern' }))],
  ])('is offered %s', async (_where, show) => {
    await renderItems([item('Lantern')]);
    await screen.findByText('Lantern');

    show();

    const menu = await openMenu('Lantern');
    expect(within(menu).getByRole('menuitem', { name: 'Put in the party chest' })).toBeVisible();
  });

  it.each([
    [false, 'Put in the party chest', true],
    [true, 'Take out of the party chest', false],
  ])('with in_party_chest %s offers "%s"', async (inChest, entry, expected) => {
    await renderItems([item('Lantern', { in_party_chest: inChest })]);

    const menu = await openMenu('Lantern');
    await choose(menu, entry);

    await waitFor(() =>
      expect(commands.setInPartyChest).toHaveBeenCalledWith(expect.any(String), expected),
    );
  });

  it('loads the holders only when the menu opens', async () => {
    await renderItems([item('Lantern')]);
    await screen.findByText('Lantern');
    expect(commands.itemHolders).not.toHaveBeenCalled();

    await openMenu('Lantern');

    expect(commands.itemHolders).toHaveBeenCalledTimes(1);
  });

  it('assigns the item to an NPC and lists the NPC under Remove from', async () => {
    const core = await renderItems([item('Lantern')]);
    const lantern = core.entities.find((e) => e.name === 'Lantern')!;

    await choose(await openMenu('Lantern'), 'Assign to an NPC…');
    const picker = await screen.findByRole('dialog', { name: 'Assign Lantern' });
    fireEvent.change(within(picker).getByLabelText('Search NPCs'), { target: { value: 'maren' } });
    expect(within(picker).queryByRole('button', { name: /Sera/ })).not.toBeInTheDocument();
    fireEvent.click(await within(picker).findByRole('button', { name: /Maren Holt/ }));

    await waitFor(() => expect(core.holders[lantern.id]).toEqual(['maren']));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(
      await within(await openMenu('Lantern')).findByRole('menuitem', {
        name: 'Remove from Maren Holt',
      }),
    ).toBeInTheDocument();
  });

  it('disables NPCs that already carry the item and removes a holder', async () => {
    const core = await renderItems([item('Lantern')]);
    const lantern = core.entities.find((e) => e.name === 'Lantern')!;
    core.holders[lantern.id] = ['maren'];

    const menu = await openMenu('Lantern');
    await choose(menu, 'Assign to an NPC…');
    const picker = await screen.findByRole('dialog', { name: 'Assign Lantern' });

    expect(await within(picker).findByRole('button', { name: /Maren Holt/ })).toBeDisabled();
    fireEvent.click(within(picker).getByRole('button', { name: 'Close' }));
    await choose(await openMenu('Lantern'), 'Remove from Maren Holt');

    await waitFor(() => expect(core.holders[lantern.id]).toEqual([]));
  });
});

describe('carried by', () => {
  it('lists the holders in the sheet and opens the NPC', async () => {
    const core = await renderItems([item('Lantern')]);
    const lantern = core.entities.find((e) => e.name === 'Lantern')!;
    core.holders[lantern.id] = ['maren'];

    fireEvent.click(await screen.findByRole('button', { name: 'Lantern' }));
    const sheet = await screen.findByRole('dialog', { name: 'Lantern' });
    const carried = await within(sheet).findByRole('region', { name: 'Carried by' });
    fireEvent.click(within(carried).getByRole('button', { name: 'Maren Holt' }));

    await screen.findByRole('heading', { name: 'NPCs' });
  });
});
