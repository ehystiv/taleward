import { useLingui } from '@lingui/react/macro';
import { ErrorAlert } from '../../components/ErrorAlert';
import { RichTextEditor } from '../../editor/RichTextEditor';
import type { Doc } from '../entities/types';
import { useSaveScratchpad, useScratchpad } from './api';
import { useAutosave } from '../entities/autosave';
import { SaveStatus } from './SaveStatus';

const labelId = 'scratchpad-label';

function PadEditor({ initial }: { initial: Doc | null }) {
  const { t } = useLingui();
  const { status, schedule } = useAutosave('scratchpad', useSaveScratchpad());
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="sr-only">
        {t`Scratchpad`}
      </span>
      <RichTextEditor value={initial} onChange={schedule} labelledBy={labelId} />
      <SaveStatus status={status} />
    </div>
  );
}

/** One free rich-text area for loose ideas; it is not an entity, so it has no backlinks. */
export function Scratchpad() {
  const { data, error } = useScratchpad();
  if (error) return <ErrorAlert error={error} />;
  if (data === undefined) return null;
  return <PadEditor initial={data} />;
}
