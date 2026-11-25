import { useLingui } from '@lingui/react/macro';
import { NotebookPen } from 'lucide-react';
import { useState, type Ref } from 'react';
import { label, textInput } from '../../../components/styles';
import { useAutosave } from '../../entities/autosave';
import { useBattleNotes, useSaveBattleNotes } from './api';

interface BattleNotesProps {
  mapId: string;
  /** Lets the toolbar focus the notes. */
  textareaRef: Ref<HTMLTextAreaElement>;
}

function NotesEditor({ mapId, initial, textareaRef }: BattleNotesProps & { initial: string }) {
  const { t } = useLingui();
  const [text, setText] = useState(initial);
  const { schedule } = useAutosave(`battle-notes-${mapId}`, useSaveBattleNotes(mapId));

  return (
    <textarea
      ref={textareaRef}
      aria-label={t`Battle notes`}
      className={`${textInput} min-h-24 resize-y`}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        schedule(e.target.value);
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
