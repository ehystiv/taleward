import { useLingui } from '@lingui/react/macro';
import { NotebookPen } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import { label, textInput } from '../../../components/styles';
import { useBattleNotes, useSaveBattleNotes } from './api';

const SAVE_DELAY_MS = 600;

interface BattleNotesProps {
  mapId: string;
  /** Lets the toolbar focus the notes. */
  textareaRef: Ref<HTMLTextAreaElement>;
}

function NotesEditor({ mapId, initial, textareaRef }: BattleNotesProps & { initial: string }) {
  const { t } = useLingui();
  const [text, setText] = useState(initial);
  const save = useSaveBattleNotes(mapId).mutate;
  const pending = useRef<{ timer: number; text: string } | null>(null);

  // Typing is saved after a pause, and anything still waiting is saved on leaving.
  const flush = useCallback(() => {
    if (!pending.current) return;
    window.clearTimeout(pending.current.timer);
    save(pending.current.text);
    pending.current = null;
  }, [save]);
  useEffect(() => flush, [flush]);

  return (
    <textarea
      ref={textareaRef}
      aria-label={t`Battle notes`}
      className={`${textInput} min-h-24 resize-y`}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (pending.current) window.clearTimeout(pending.current.timer);
        pending.current = { text: e.target.value, timer: window.setTimeout(flush, SAVE_DELAY_MS) };
      }}
    />
  );
}

/** The GM's private notes for a fight, under the map. */
export function BattleNotes({ mapId, textareaRef }: BattleNotesProps) {
  const notes = useBattleNotes(mapId).data;
  const { t } = useLingui();
  return (
    <section
      aria-label={t`Battle notes section`}
      className="flex flex-col gap-2 rounded-sm border border-border-faint bg-surface p-4"
    >
      <div className="flex items-center gap-2 font-display text-text-secondary">
        <NotebookPen aria-hidden="true" size={16} />
        {t`Battle notes`}
        <span className={label}>{t`GM only`}</span>
      </div>
      {notes !== undefined && (
        <NotesEditor mapId={mapId} initial={notes} textareaRef={textareaRef} />
      )}
    </section>
  );
}
