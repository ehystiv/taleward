import { fireEvent, screen } from '@testing-library/react';
import { combatantBuilder } from '../../../test/mapBuilders';
import { renderWithQuery } from '../../../test/renderWithQuery';
import { RollInitiativeDialog } from './RollInitiativeDialog';

describe('RollInitiativeDialog', () => {
  it.each([
    [2, 12, 14],
    [-1, 12, 11],
    [null, 12, 12],
  ])('modifier %s with a die of %s rolls %s', (initiativeModifier, die, total) => {
    const onRoll = vi.fn();
    const combatants = [
      combatantBuilder({ tokenId: 'a', initiativeModifier }),
      combatantBuilder({ tokenId: 'b', initiative: 9 }),
    ];
    renderWithQuery(
      <RollInitiativeDialog
        combatants={combatants}
        onRoll={onRoll}
        onClose={vi.fn()}
        d20={() => die}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Roll' }));

    expect(onRoll).toHaveBeenCalledWith([{ tokenId: 'a', value: total }]);
  });

  it('cannot roll when everyone has a value', () => {
    const combatants = [combatantBuilder({ initiative: 3 })];
    renderWithQuery(
      <RollInitiativeDialog combatants={combatants} onRoll={vi.fn()} onClose={vi.fn()} />,
    );

    expect(screen.getByRole('button', { name: 'Roll' })).toBeDisabled();
  });
});
