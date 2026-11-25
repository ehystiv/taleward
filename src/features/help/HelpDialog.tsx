import { useLingui } from '@lingui/react/macro';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Modal } from '../../components/Modal';
import { ShortcutTables } from './ShortcutTables';
import { topics, type TopicId } from './topics';

interface HelpDialogProps {
  initial: TopicId;
  onClose: () => void;
}

/** Ten topics: the list on the left, the text of the chosen one on the right. */
export function HelpDialog({ initial, onClose }: HelpDialogProps) {
  const { t, i18n } = useLingui();
  const [current, setCurrent] = useState(initial);
  const article = useRef<HTMLElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const topic = topics.find((x) => x.id === current);

  useEffect(() => {
    article.current?.scrollTo?.({ top: 0 });
  }, [current]);

  const onListKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = topics.findIndex((x) => x.id === current);
    const next = (index + step + topics.length) % topics.length;
    const target = topics[next];
    if (!target) return;
    setCurrent(target.id);
    buttons.current[next]?.focus();
  };

  if (!topic) return null;
  return (
    <Modal title={t`Help`} size="md" onClose={onClose}>
      <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-5 max-[760px]:grid-cols-[minmax(0,1fr)]">
        <nav aria-label={t`Help topics`}>
          <ul className="flex flex-col gap-0.5 max-[760px]:flex-row max-[760px]:flex-wrap">
            {topics.map((x, index) => (
              <li key={x.id}>
                <button
                  type="button"
                  ref={(el) => {
                    buttons.current[index] = el;
                  }}
                  aria-current={x.id === current ? 'page' : undefined}
                  onClick={() => setCurrent(x.id)}
                  onKeyDown={onListKey}
                  className={`w-full rounded-sm px-3 py-1.5 text-left font-display text-sm ${
                    x.id === current
                      ? 'bg-active-bg text-gold-light'
                      : 'text-text-secondary hover:text-text'
                  }`}
                >
                  {i18n._(x.title)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <article
          ref={article}
          aria-labelledby="help-topic"
          tabIndex={0}
          className="flex max-h-[min(26rem,50vh)] max-w-[62ch] flex-col gap-3 overflow-y-auto pr-2"
        >
          <h3 id="help-topic" className="text-lg text-gold-light">
            {i18n._(topic.title)}
          </h3>
          {topic.body.map((paragraph) => (
            <p key={paragraph.id}>{i18n._(paragraph)}</p>
          ))}
          {topic.id === 'shortcuts' && <ShortcutTables />}
        </article>
      </div>
    </Modal>
  );
}
