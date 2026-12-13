import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { commands } from '../../../bindings';
import { installFakeCore } from '../../../test/fakeCore';
import { combatantBuilder, encounterBuilder } from '../../../test/mapBuilders';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { tokenBuilder } from '../canvas/mapBuilders';
import type { MapCanvasHandle } from '../canvas/MapCanvas';
import { InitiativePanel } from './InitiativePanel';

vi.mock('../../../bindings');

const handle = { centerOn: vi.fn(), select: vi.fn() } as unknown as MapCanvasHandle;

const maren = combatantBuilder({
  tokenId: 'a',
  label: 'Maren',
  alignment: 'ally',
  initiative: 19,
  hp: 24,
  hpMax: 30,
});
const ogre = combatantBuilder({ tokenId: 'b', label: 'Ogre', initiative: 14, hp: 8, hpMax: 59 });
const goblin = combatantBuilder({
  tokenId: 'c',
  label: 'Goblin',
  hp: 0,
  hpMax: 7,
  defeated: true,
  conditions: [
    { key: 'poisoned', label: null, rounds: 2 },
    { key: 'custom:hasted', label: 'Hasted', rounds: null },
  ],
});

async function renderPanel(combatants = [maren, ogre, goblin]) {
  const core = installFakeCore({
    encounters: { m1: encounterBuilder(combatants, { round: 3, activeTokenId: 'b' }) },
  });
  core.system = {
    ...core.system,
    conditions: [{ key: 'poisoned', label: 'Poisoned', color: 'magenta' }],
  };
  const tokens = [tokenBuilder({ id: 'a', x: 40, y: 60 })];
  renderWithQuery(<InitiativePanel mapId="m1" tokens={tokens} canvas={{ current: handle }} />);
  await screen.findByText('Maren');
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const clickInDialog = async (name: string) =>
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name }));

describe('roster', () => {
  it('lists combatants in the core order with the round', async () => {
    await renderPanel();

    const names = screen.getAllByRole('listitem').map((r) => within(r).getByRole('strong'));
    expect(names.map((n) => n.textContent)).toEqual(['Maren', 'Ogre', 'Goblin']);
    expect(screen.getByRole('heading', { name: /Round 3/ })).toBeInTheDocument();
  });

  it('marks the active row and greys out the defeated one', async () => {
    await renderPanel();

    const [, active, defeated] = screen.getAllByRole('listitem');
    expect(active).toHaveAttribute('aria-current', 'true');
    expect(defeated).toHaveClass('opacity-50');
    expect(within(defeated!).getByText('Defeated')).toBeInTheDocument();
  });

  it('shows HP, a dash when unknown, and condition chips with rounds', async () => {
    const statue = combatantBuilder({ tokenId: 'x', label: 'Statue', hp: null, hpMax: null });
    await renderPanel([maren, statue, goblin]);

    expect(screen.getByText('24/30')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(await screen.findByText('Poisoned')).toBeInTheDocument();
    expect(screen.getByText('Hasted')).toBeInTheDocument();
  });

  it('explains how to add combatants when empty', async () => {
    installFakeCore();
    renderWithQuery(<InitiativePanel mapId="m1" tokens={[]} canvas={{ current: handle }} />);

    expect(await screen.findByText(/Drag tokens here/)).toBeInTheDocument();
  });
});

describe('turns', () => {
  it('Next turn advances the encounter', async () => {
    await renderPanel();

    click(/Next turn/);

    await waitFor(() => expect(commands.nextTurn).toHaveBeenCalledWith('m1'));
  });

  it('Space advances the turn when focus is free', async () => {
    await renderPanel();

    fireEvent.keyDown(document.body, { key: ' ' });

    await waitFor(() => expect(commands.nextTurn).toHaveBeenCalledWith('m1'));
  });

  it('Space does not advance while typing', async () => {
    await renderPanel();

    fireEvent.keyDown(screen.getByLabelText('Initiative of Ogre'), { key: ' ' });

    expect(commands.nextTurn).not.toHaveBeenCalled();
  });
});

describe('hp', () => {
  it.each([
    ['Enter', -8],
    ['Damage', -8],
    ['Heal', 8],
  ])('%s applies %s', async (how, delta) => {
    await renderPanel();
    const amount = screen.getByLabelText('Damage or healing for Ogre');
    fireEvent.change(amount, { target: { value: '8' } });

    if (how === 'Enter') fireEvent.keyDown(amount, { key: 'Enter' });
    else click(`${how} Ogre`);

    await waitFor(() => expect(commands.applyHpChange).toHaveBeenCalledWith('b', delta));
    expect(amount).toHaveValue(null);
  });

  it('ignores an empty amount', async () => {
    await renderPanel();

    click('Heal Ogre');

    expect(commands.applyHpChange).not.toHaveBeenCalled();
  });
});

describe('initiative value', () => {
  it('saves on blur and centres the map on the token', async () => {
    await renderPanel();
    const field = screen.getByLabelText('Initiative of Maren');

    fireEvent.change(field, { target: { value: '21' } });
    fireEvent.blur(field);

    await waitFor(() =>
      expect(commands.setInitiatives).toHaveBeenCalledWith('m1', [{ tokenId: 'a', value: 21 }]),
    );
    expect(handle.centerOn).toHaveBeenCalledWith(40, 60);
    expect(handle.select).toHaveBeenCalledWith({ kind: 'token', id: 'a' });
  });

  it('saves on Enter', async () => {
    await renderPanel();
    const field = screen.getByLabelText('Initiative of Maren');
    field.focus();

    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() => expect(commands.setInitiatives).toHaveBeenCalledTimes(1));
  });

  it('does not save an unchanged value', async () => {
    await renderPanel();

    fireEvent.blur(screen.getByLabelText('Initiative of Maren'));

    expect(commands.setInitiatives).not.toHaveBeenCalled();
  });

  it('clears the value without moving the map', async () => {
    await renderPanel();
    const field = screen.getByLabelText('Initiative of Maren');

    fireEvent.change(field, { target: { value: '' } });
    fireEvent.blur(field);

    await waitFor(() =>
      expect(commands.setInitiatives).toHaveBeenCalledWith('m1', [{ tokenId: 'a', value: null }]),
    );
    expect(handle.centerOn).not.toHaveBeenCalled();
  });
});

describe('row and footer actions', () => {
  it.each([
    ['Duplicate Ogre', () => expect(commands.duplicateCombatant).toHaveBeenCalledWith('b')],
    [
      'Remove Ogre from initiative',
      () => expect(commands.removeFromInitiative).toHaveBeenCalledWith('b'),
    ],
    ['Add all tokens', () => expect(commands.addAllToInitiative).toHaveBeenCalledWith('m1')],
  ])('%s', async (name, check) => {
    await renderPanel();

    click(name);

    await waitFor(check);
  });

  it('saves the conditions picked from a row', async () => {
    await renderPanel();

    click('Add condition to Ogre');
    fireEvent.click(await screen.findByRole('button', { name: 'Poisoned' }));

    await waitFor(() =>
      expect(commands.setTokenConditions).toHaveBeenCalledWith('b', [
        { key: 'poisoned', label: null, rounds: null },
      ]),
    );
  });

  it('exposes the drop zone for dragged tokens', async () => {
    await renderPanel();

    expect(screen.getByRole('complementary', { name: 'Initiative' })).toHaveAttribute(
      'data-initiative-drop',
    );
  });
});

describe('end encounter', () => {
  it.each([
    ['Keep HP and conditions', false],
    ['Reset HP and conditions', true],
  ])('%s calls endEncounter(reset=%s)', async (name, reset) => {
    await renderPanel();
    click('End encounter');

    await clickInDialog(name);

    await waitFor(() => expect(commands.endEncounter).toHaveBeenCalledWith('m1', reset));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Cancel keeps the encounter', async () => {
    await renderPanel();
    click('End encounter');

    await clickInDialog('Cancel');

    expect(commands.endEncounter).not.toHaveBeenCalled();
  });
});

describe('roll initiative', () => {
  it('rolls once for the combatants without a value', async () => {
    await renderPanel();
    click('Roll');

    await clickInDialog('Roll');

    await waitFor(() => expect(commands.setInitiatives).toHaveBeenCalledTimes(1));
    const [mapId, values] = vi.mocked(commands.setInitiatives).mock.calls[0]!;
    expect(mapId).toBe('m1');
    expect(values.map((v) => v.tokenId)).toEqual(['c']);
  });
});
