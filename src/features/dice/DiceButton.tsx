import { useLingui } from '@lingui/react/macro';
import { Dices } from 'lucide-react';
import { useEffect } from 'react';
import { iconButton } from '../../components/styles';
import { isPlainKey } from '../help/shortcutGuard';
import { DiceTray } from './DiceTray';
import { useDiceStore } from './dice-store';

/** The header button and the D key, which toggle the floating dice tray. */
export function DiceButton() {
  const { t } = useLingui();
  const open = useDiceStore((s) => s.open);
  const toggle = useDiceStore((s) => s.toggle);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'd' && !event.shiftKey && isPlainKey(event)) toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  return (
    <>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Dice tray`}
        title={`${t`Dice tray`} (D)`}
        aria-pressed={open}
        onClick={toggle}
      >
        <Dices aria-hidden="true" size={16} />
      </button>
      {open && <DiceTray />}
    </>
  );
}
