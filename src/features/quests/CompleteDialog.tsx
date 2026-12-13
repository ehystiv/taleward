import { useLingui } from '@lingui/react/macro';
import { ArrowRight, Check } from 'lucide-react';
import { Modal } from '../../components/Modal';
import { useSectionApi } from '../../components/section/SectionApi';
import { ghostButton } from '../../components/styles';
import { useCompleteQuest } from './api';

interface CompleteDialogProps {
  quest: { id: string; name: string };
  onClose: () => void;
}

const choice =
  'flex flex-col gap-1 rounded-md border border-border-subtle p-3 text-left enabled:hover:border-gold enabled:hover:bg-active-bg disabled:opacity-50';

/** Asks how to close a quest: just complete it, or complete it and start the next one. */
export function CompleteDialog({ quest, onClose }: CompleteDialogProps) {
  const { t } = useLingui();
  const api = useSectionApi();
  const complete = useCompleteQuest();

  async function finish(nextName: string | null) {
    try {
      const next = await complete.mutateAsync({ id: quest.id, nextName });
      onClose();
      if (next) api.edit(next.id);
    } catch {
      // The mutation hook already showed the error; keep the dialog open.
    }
  }

  return (
    <Modal
      title={t`Complete "${quest.name}"`}
      onClose={onClose}
      footer={
        <button type="button" className={`${ghostButton} ml-auto`} onClick={onClose}>
          {t`Cancel`}
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          className={choice}
          disabled={complete.isPending}
          onClick={() => void finish(null)}
        >
          <b className="inline-flex items-center gap-2 font-display text-gold-light">
            <Check aria-hidden="true" size={16} />
            {t`Complete only`}
          </b>
          <small className="text-text-secondary">{t`The story ends here.`}</small>
        </button>
        <button
          type="button"
          className={choice}
          disabled={complete.isPending}
          onClick={() => void finish(t`${quest.name} (continued)`)}
        >
          <b className="inline-flex items-center gap-2 font-display text-gold-light">
            <ArrowRight aria-hidden="true" size={16} />
            {t`Complete and continue`}
          </b>
          <small className="text-text-secondary">{t`Complete it and create the next quest in the chain.`}</small>
        </button>
      </div>
    </Modal>
  );
}
