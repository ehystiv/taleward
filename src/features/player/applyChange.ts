import type { PlayerChange_Serialize as PlayerChange, PlayerView_Serialize } from '../../bindings';

const upsert = <T extends { id: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

/**
 * Applies one `player://changed` delta to the view. Changes that need a refetch (map shown,
 * reload, fog) leave the view unchanged: the fog is painted straight onto the mask.
 */
export function applyPlayerChange(
  view: PlayerView_Serialize,
  change: PlayerChange,
): PlayerView_Serialize {
  switch (change.kind) {
    case 'TokenUpserted':
      return { ...view, tokens: upsert(view.tokens, change.data) };
    case 'TokenRemoved':
      return { ...view, tokens: view.tokens.filter((t) => t.id !== change.data) };
    case 'PinUpserted':
      return { ...view, pins: upsert(view.pins, change.data) };
    case 'PinRemoved':
      return { ...view, pins: view.pins.filter((p) => p.id !== change.data) };
    case 'ActiveTokenChanged':
      return { ...view, activeTokenId: change.data };
    case 'ShowImage':
      return { ...view, image: change.data };
    case 'HideImage':
      return { ...view, image: null };
    case 'Blank':
      return { ...view, blank: change.data };
    case 'ViewSent':
      return { ...view, view: change.data };
    case 'Fit':
      return { ...view, view: null };
    case 'MapShown':
    case 'Reloaded':
    case 'FogChanged':
      return view;
  }
}
