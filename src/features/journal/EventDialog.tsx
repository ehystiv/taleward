import { useLingui } from '@lingui/react/macro';
import { Check, Trash2 } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import type { Calendar, Event, EventInput_Deserialize, EventKind, GameTime } from '../../bindings';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Modal } from '../../components/Modal';
import { dangerButton, ghostButton, goldButton, label, textInput } from '../../components/styles';
import { Select } from '../../components/Select';
import { GameDateFields } from '../campaign/GameDateFields';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from './api';
import { eventKinds, useEventKindLabels } from './eventKinds';

interface EventDialogProps {
  /** The event to edit; null creates a new one. */
  event: Event | null;
  calendar: Calendar;
  /** Date and time of a new event. */
  now: GameTime;
  onClose: () => void;
}

/** Creates, edits or deletes a timeline event. */
export function EventDialog({ event, calendar, now, onClose }: EventDialogProps) {
  const { t } = useLingui();
  const kindLabels = useEventKindLabels();
  const create = useCreateEvent();
  const update = useUpdateEvent();
  const remove = useDeleteEvent();
  const [title, setTitle] = useState(event?.title ?? '');
  const [kind, setKind] = useState<EventKind>(event?.kind ?? 'history');
  const [gameDate, setGameDate] = useState(event?.gameDate ?? now);
  const [notes, setNotes] = useState(event?.body ?? '');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const canSave = title.trim() !== '';

  async function save(submit: SubmitEvent<HTMLFormElement>) {
    submit.preventDefault();
    if (!canSave) return;
    const input: EventInput_Deserialize = {
      gameDate,
      title: title.trim(),
      kind,
      body: notes.trim() || null,
    };
    try {
      if (event) await update.mutateAsync({ id: event.id, input });
      else await create.mutateAsync(input);
      onClose();
    } catch {
      // The mutation hooks already showed the error; keep the dialog open.
    }
  }

  async function confirmDelete() {
    if (!event) return;
    try {
      await remove.mutateAsync(event.id);
      onClose();
    } catch {
      setConfirmingDelete(false);
    }
  }

  return (
    <Modal
      title={event ? t`Edit event` : t`New event`}
      onClose={onClose}
      footer={
        <>
          {event && (
            <button
              type="button"
              className={`${dangerButton} mr-auto`}
              onClick={() => setConfirmingDelete(true)}
            >
              <Trash2 aria-hidden="true" size={16} />
              {t`Delete`}
            </button>
          )}
          <button
            type="button"
            className={`${ghostButton} ${event ? '' : 'ml-auto'}`}
            onClick={onClose}
          >
            {t`Cancel`}
          </button>
          <button type="submit" form="event-form" className={goldButton} disabled={!canSave}>
            <Check aria-hidden="true" size={16} />
            {t`Save`}
          </button>
        </>
      }
    >
      <form id="event-form" onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <div className="flex flex-col gap-1">
            <label htmlFor="event-title" className={label}>{t`Title`}</label>
            <input
              id="event-title"
              className={textInput}
              value={title}
              required
              autoComplete="off"
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="event-kind" className={label}>{t`Kind`}</label>
            <Select
              id="event-kind"
              value={kind}
              onChange={(v) => setKind(v as EventKind)}
              options={eventKinds.map((k) => ({ value: k, label: kindLabels[k] }))}
            />
            {kind === 'deadline' && (
              <p className="text-xs text-text-muted">{t`Shown in red once the date has passed.`}</p>
            )}
          </div>
        </div>
        <GameDateFields
          idPrefix="event-date"
          calendar={calendar}
          value={gameDate}
          withTime
          onChange={setGameDate}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="event-notes" className={label}>{t`Notes`}</label>
          <textarea
            id="event-notes"
            rows={3}
            className={textInput}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </form>
      {confirmingDelete && event && (
        <ConfirmDialog
          title={t`Delete this event?`}
          description={t`"${event.title}" will be removed from the timeline.`}
          confirmLabel={t`Delete`}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
    </Modal>
  );
}
