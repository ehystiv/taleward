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
  const box = new DiceBox({
    container: `#${containerId}`,
    assetPath: '/assets/dice-box/',
    scale: 11,
    themeColor: '#7a1f3d',
  });
  await box.init();
  // dice-box never settles a roll that is cleared midway, so clearing resolves it with no rolls.
  let abandonRoll = () => {};
  return {
    roll: async (counts) => {
      const abandoned = new Promise<never[]>((resolve) => (abandonRoll = () => resolve([])));
      const rolls = await Promise.race([box.roll(toNotations(counts)), abandoned]);
      return rolls.map(({ sides, value }) => ({ sides: Number(sides), value }));
    },
    clear: () => {
      abandonRoll();
      box.clear();
    },
  };
}
