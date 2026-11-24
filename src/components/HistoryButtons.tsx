import { useLingui } from '@lingui/react/macro';
import { Redo2, Undo2 } from 'lucide-react';
import { useEffect } from 'react';
import { useHistory } from '../features/campaign/history';
import { historyShortcut } from '../features/campaign/historyShortcut';
import { iconButton } from './styles';

/** Undo and redo buttons of the header, with their keyboard shortcuts. */
export function HistoryButtons() {
  const { t } = useLingui();
  const { canUndo, canRedo, run } = useHistory();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const direction = historyShortcut(event);
      if (!direction) return;
      event.preventDefault();
      run(direction);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Undo`}
        disabled={!canUndo}
        onClick={() => run('undo')}
      >
        <Undo2 aria-hidden="true" size={16} />
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Redo`}
        disabled={!canRedo}
        onClick={() => run('redo')}
      >
        <Redo2 aria-hidden="true" size={16} />
      </button>
    </>
  );
}
