// The package ships no types; this declares only what the arena wrapper uses.
declare module '@3d-dice/dice-box' {
  export interface RawRoll {
    sides: number | string;
    value: number;
  }
  export interface DiceBoxConfig {
    container: string;
    assetPath: string;
    scale?: number;
    themeColor?: string;
  }
  export default class DiceBox {
    constructor(config: DiceBoxConfig);
    init(): Promise<this>;
    roll(notation: string[]): Promise<RawRoll[]>;
    clear(): this;
  }
}
