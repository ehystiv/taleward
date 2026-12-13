import { useLingui } from '@lingui/react/macro';
import { useRouterState } from '@tanstack/react-router';
import { CircleHelp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { iconButton } from '../../components/styles';
import { HelpDialog } from './HelpDialog';
import { topicForPath, type TopicId } from './topics';

/** The help button, and F1, which opens the same dialog on the topic of the current screen. */
export function HelpButton() {
  const { t } = useLingui();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [topic, setTopic] = useState<TopicId | null>(null);
  const open = () => setTopic(topicForPath(pathname));

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      // Help would open behind a confirmation, which sits above ordinary dialogs.
      if (document.querySelector('[role="alertdialog"]')) return;
      if (!event.repeat) setTopic((current) => current ?? topicForPath(pathname));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pathname]);

  return (
    <>
      <button
        type="button"
        className={iconButton}
        aria-label={t`Help`}
        title={`${t`Help`} (F1)`}
        onClick={open}
      >
        <CircleHelp aria-hidden="true" size={16} />
      </button>
      {topic && <HelpDialog initial={topic} onClose={() => setTopic(null)} />}
    </>
  );
}
