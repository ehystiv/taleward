import { toNotations, type DiceCounts, type DieRoll } from './notation';

/** The 3D dice box behind a narrow interface, so tests can replace it (jsdom has no WebGL). */
export interface DiceArena {
  roll(counts: DiceCounts): Promise<DieRoll[]>;
  clear(): void;
}

/** Starts the physics world inside the element with the given id; assets are served from public/. */
export async function createDiceArena(containerId: string): Promise<DiceArena> {
  // Loaded on demand: Babylon is large and most sessions never open the tray.
  const { default: DiceBox } = await import('@3d-dice/dice-box');
  const box = new DiceBox({ container: `#${containerId}`, assetPath: '/assets/dice-box/', scale: 11 });
  await box.init();
  return {
    roll: async (counts) => {
      const rolls = await box.roll(toNotations(counts));
      return rolls.map(({ sides, value }) => ({ sides: Number(sides), value }));
    },
    clear: () => void box.clear(),
  };
}
