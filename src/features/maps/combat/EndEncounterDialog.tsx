import { useLingui } from '@lingui/react/macro';
import { Flag } from 'lucide-react';
import { Modal } from '../../../components/Modal';
import { ghostButton, goldButton } from '../../../components/styles';

interface EndEncounterDialogProps {
  /** `reset` also restores HP and clears conditions on the tokens. */
  onEnd: (reset: boolean) => void;
  onClose: () => void;
}

/** Asks what happens to HP and conditions when the encounter ends. */
export function EndEncounterDialog({ onEnd, onClose }: EndEncounterDialogProps) {
  const { t } = useLingui();
  const end = (reset: boolean) => {
    onEnd(reset);
    onClose();
  };
  return (
    <Modal
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          <Flag aria-hidden="true" size={20} />
          {t`End encounter`}
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${ghostButton} mr-auto`} onClick={onClose}>
            {t`Cancel`}
          </button>
          <button type="button" className={ghostButton} onClick={() => end(false)}>
            {t`Keep HP and conditions`}
          </button>
          <button type="button" className={goldButton} onClick={() => end(true)}>
            {t`Reset HP and conditions`}
          </button>
        </>
      }
    >
      <p className="text-text-secondary">
        {t`Clear the initiative and the round counter. What about HP and conditions?`}
      </p>
    </Modal>
  );
}
