import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithQuery } from '../../test/renderWithQuery';
import { DiceButton } from './DiceButton';
import { useDiceStore } from './dice-store';
import { createDiceArena, type DiceArena } from './diceArena';
import type { DieRoll } from './notation';

vi.mock('./diceArena');

function fakeArena(rolls: DieRoll[] = []) {
  const arena: DiceArena = { roll: vi.fn().mockResolvedValue(rolls), clear: vi.fn() };
  vi.mocked(createDiceArena).mockResolvedValue(arena);
  return arena;
}

async function openTray(rolls?: DieRoll[]) {
  const arena = fakeArena(rolls);
  renderWithQuery(<DiceButton />);
  fireEvent.click(screen.getByRole('button', { name: 'Dice tray' }));
  await screen.findByRole('region', { name: 'Dice tray' });
  return arena;
}

const die = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

beforeEach(() => {
  useDiceStore.setState({ open: false, position: null });
  Element.prototype.setPointerCapture = () => {};
});

describe('opening', () => {
  it('opens and closes from the header button', async () => {
    await openTray();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('region', { name: 'Dice tray' })).not.toBeInTheDocument();
  });

  it('toggles with the D key', async () => {
    fakeArena();
    renderWithQuery(<DiceButton />);

    fireEvent.keyDown(document.body, { key: 'd' });
    expect(await screen.findByRole('region', { name: 'Dice tray' })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: 'd' });

    expect(screen.queryByRole('region', { name: 'Dice tray' })).not.toBeInTheDocument();
  });

  it('ignores D while typing', () => {
    fakeArena();
    renderWithQuery(
      <>
        <input aria-label="Name" />
        <DiceButton />
      </>,
    );

    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'd' });

    expect(screen.queryByRole('region', { name: 'Dice tray' })).not.toBeInTheDocument();
  });

  it('closes with Esc', async () => {
    await openTray();

    fireEvent.keyDown(screen.getByRole('region', { name: 'Dice tray' }), { key: 'Escape' });

    expect(screen.queryByRole('region', { name: 'Dice tray' })).not.toBeInTheDocument();
  });
});

describe('rolling', () => {
  it('rolls the selected dice and shows each value and the total', async () => {
    const arena = await openTray([
      { sides: 6, value: 3 },
      { sides: 6, value: 5 },
      { sides: 20, value: 9 },
    ]);
    const roll = screen.getByRole('button', { name: 'Roll' });
    expect(roll).toBeDisabled();

    fireEvent.click(die('d6'));
    fireEvent.click(die('d6'));
    fireEvent.click(die('d20'));
    await waitFor(() => expect(roll).toBeEnabled());
    fireEvent.click(roll);

    expect(await screen.findByText('2d6 + 1d20 = 17')).toBeInTheDocument();
    expect(screen.getByText('3, 5, 9')).toBeInTheDocument();
    expect(arena.roll).toHaveBeenCalledWith({ 6: 2, 20: 1 });
  });

  it('shows the count on a selected die and Clear resets it', async () => {
    const arena = await openTray();

    fireEvent.click(die('d8'));
    fireEvent.click(die('d8'));
    expect(die('d8')).toHaveTextContent('×2');
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(die('d8')).not.toHaveTextContent('×');
    expect(arena.clear).toHaveBeenCalled();
  });

  it('can roll again after Clear interrupts a roll', async () => {
    const arena = await openTray([{ sides: 6, value: 4 }]);
    vi.mocked(arena.roll).mockResolvedValueOnce([]);

    fireEvent.click(die('d6'));
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    fireEvent.click(die('d6'));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Roll' })).toBeEnabled());
  });
});

describe('dragging', () => {
  const dragTo = (x: number, y: number) => {
    const bar = screen.getByText('Dice tray', { selector: 'span' }).parentElement as HTMLElement;
    fireEvent.pointerDown(bar, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(bar, { clientX: x, clientY: y, pointerId: 1 });
    fireEvent.pointerUp(bar, { pointerId: 1 });
  };

  it.each([
    ['follows the pointer', 110, 60, { x: 100, y: 50 }],
    ['stays inside the viewport', -40, -40, { x: 0, y: 0 }],
  ])('%s', async (_name, x, y, expected) => {
    await openTray();

    await act(async () => dragTo(x, y));

    expect(useDiceStore.getState().position).toEqual(expected);
  });

  it('does not move after the pointer is released', async () => {
    await openTray();
    await act(async () => dragTo(110, 60));

    fireEvent.pointerMove(screen.getByRole('region', { name: 'Dice tray' }).firstElementChild!, {
      clientX: 300,
      clientY: 300,
    });

    expect(useDiceStore.getState().position).toEqual({ x: 100, y: 50 });
  });
});
