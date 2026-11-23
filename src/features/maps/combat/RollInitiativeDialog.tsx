import { useLingui } from '@lingui/react/macro';
import { Dices } from 'lucide-react';
import type { Combatant_Serialize as Combatant } from '../../../bindings';
import { Modal } from '../../../components/Modal';
import { ghostButton, goldButton } from '../../../components/styles';
import { rollD20, rollInitiative } from './helpers';

interface RollInitiativeDialogProps {
  combatants: Combatant[];
  /** Saves every rolled value at once. */
  onRoll: (values: { tokenId: string; value: number }[]) => void;
  onClose: () => void;
  /** The die; replaced in tests. */
  d20?: () => number;
}

/** Confirms rolling d20 + modifier for the combatants that have no initiative yet. */
export function RollInitiativeDialog({
  combatants,
  onRoll,
  onClose,
  d20 = rollD20,
}: RollInitiativeDialogProps) {
  const { t } = useLingui();
  const missing = combatants.filter((c) => c.initiative === null);
  return (
    <Modal
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          <Dices aria-hidden="true" size={20} />
          {t`Roll initiative`}
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button
            type="button"
            className={goldButton}
            disabled={missing.length === 0}
            onClick={() => {
              onRoll(
                missing.map((c) => ({
                  tokenId: c.tokenId,
                  value: rollInitiative(c.initiativeModifier, d20),
                })),
              );
              onClose();
            }}
          >
            {t`Roll`}
          </button>
        </>
      }
    >
      <p className="text-text-secondary">
        {t`Rolls d20 plus the initiative modifier for the ${missing.length} combatants without a value. Existing values are kept.`}
      </p>
    </Modal>
  );
}
