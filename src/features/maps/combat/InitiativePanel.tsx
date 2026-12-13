import { useLingui } from '@lingui/react/macro';
import { Dices, Flag, MousePointerClick, SkipForward, Users } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { ghostButton, goldButton, hint, label } from '../../../components/styles';
import { isPlainKey } from '../../help/shortcutGuard';
import type { MapCanvasHandle } from '../canvas/MapCanvas';
import type { Token } from '../canvas/types';
import {
  useAddAllToInitiative,
  useApplyHpChange,
  useDuplicateCombatant,
  useEncounter,
  useEndEncounter,
  useNextTurn,
  useRemoveFromInitiative,
  useSetInitiatives,
  useSetTokenConditions,
} from './api';
import { CombatantRow } from './CombatantRow';
import { EndEncounterDialog } from './EndEncounterDialog';
import { RollInitiativeDialog } from './RollInitiativeDialog';

interface InitiativePanelProps {
  mapId: string;
  /** The map's tokens, to find where a combatant stands. */
  tokens: Token[];
  canvas: RefObject<MapCanvasHandle | null>;
}

// Space keeps working on a focused slider, button or link.
const KEEPS_SPACE = 'input, button, a';

/** The initiative list of a combat map: turn order, HP, conditions and the encounter controls. */
export function InitiativePanel({ mapId, tokens, canvas }: InitiativePanelProps) {
  const { t } = useLingui();
  const encounter = useEncounter(mapId).data;
  const [dialog, setDialog] = useState<'roll' | 'end' | null>(null);
  const nextTurn = useNextTurn(mapId).mutate;
  const addAll = useAddAllToInitiative(mapId);
  const setInitiatives = useSetInitiatives(mapId);
  const applyHp = useApplyHpChange();
  const setConditions = useSetTokenConditions();
  const duplicate = useDuplicateCombatant();
  const remove = useRemoveFromInitiative();
  const endEncounter = useEndEncounter(mapId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !isPlainKey(e) || (e.target as Element).closest?.(KEEPS_SPACE)) return;
      e.preventDefault();
      nextTurn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nextTurn]);

  function setInitiative(tokenId: string, value: number | null) {
    setInitiatives.mutate([{ tokenId, value }]);
    const token = tokens.find((x) => x.id === tokenId);
    if (value === null || !token) return;
    canvas.current?.centerOn(token.x, token.y);
    canvas.current?.select({ kind: 'token', id: tokenId });
  }

  const combatants = encounter?.combatants ?? [];
  return (
    <aside
      aria-label={t`Initiative`}
      data-initiative-drop
      className="flex min-w-0 flex-col self-start rounded-sm border border-border-faint bg-surface-modal"
    >
      <div className="flex items-center gap-3 border-b border-border-faint p-3">
        <div className="flex flex-col leading-tight">
          <span className={label}>{t`Initiative`}</span>
          <h3 className="whitespace-nowrap font-display text-lg text-gold-light">
            {t`Round`} <span className="font-mono">{encounter?.round ?? 0}</span>
          </h3>
        </div>
        <button
          type="button"
          className={`${goldButton} ml-auto whitespace-nowrap`}
          title={`${t`Next turn`} (${t`Space`})`}
          onClick={() => nextTurn()}
        >
          <SkipForward aria-hidden="true" size={16} />
          {t`Next turn`}
          <kbd className="rounded-sm border border-surface-deep/40 px-1.5 font-mono text-xs max-[1180px]:hidden">
            {t`Space`}
          </kbd>
        </button>
      </div>
      {combatants.length === 0 ? (
        <p className={`${hint} p-4`}>
          <MousePointerClick aria-hidden="true" size={16} className="mr-2 inline" />
          {t`Drag tokens here, right-click a token, or add all tokens.`}
        </p>
      ) : (
        <ul className="flex flex-col gap-2 p-2">
          {combatants.map((c) => (
            <CombatantRow
              key={c.tokenId}
              combatant={c}
              active={c.tokenId === encounter?.activeTokenId}
              onInitiative={(value) => setInitiative(c.tokenId, value)}
              onHp={(delta) => applyHp.mutate({ tokenId: c.tokenId, delta })}
              onConditions={(conditions) =>
                setConditions.mutate({ tokenId: c.tokenId, conditions })
              }
              onDuplicate={() => duplicate.mutate(c.tokenId)}
              onRemove={() => remove.mutate(c.tokenId)}
            />
          ))}
        </ul>
      )}
      <div className="grid grid-cols-2 gap-2 border-t border-border-faint p-3">
        <button type="button" className={ghostButton} onClick={() => addAll.mutate()}>
          <Users aria-hidden="true" size={14} />
          {t`Add all tokens`}
        </button>
        <button
          type="button"
          className={ghostButton}
          disabled={combatants.length === 0}
          onClick={() => setDialog('roll')}
        >
          <Dices aria-hidden="true" size={14} />
          {t`Roll`}
        </button>
        <button
          type="button"
          className={`${ghostButton} col-span-2 text-danger`}
          onClick={() => setDialog('end')}
        >
          <Flag aria-hidden="true" size={14} />
          {t`End encounter`}
        </button>
      </div>
      {dialog === 'roll' && (
        <RollInitiativeDialog
          combatants={combatants}
          onRoll={(values) => setInitiatives.mutate(values)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'end' && (
        <EndEncounterDialog
          onEnd={(reset) => endEncounter.mutate(reset)}
          onClose={() => setDialog(null)}
        />
      )}
    </aside>
  );
}
