import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Trans, useLingui } from '@lingui/react/macro';
import type { FormulaProblem } from '../../bindings';
import { keyFromLabel } from './draftSystem';
import { FieldRow } from './FieldRow';
import type { DraftField, DraftGroup, Validation } from './validation';

interface FieldsTableProps {
  fields: DraftField[];
  groups: DraftGroup[];
  validation: Validation;
  /** Formula problems found by the core, by field uid. */
  formulaProblems: ReadonlyMap<string, FormulaProblem>;
  /** The core is still checking the formulas. */
  checking: boolean;
  onChange: (fields: DraftField[]) => void;
}

export function FieldsTable({
  fields,
  groups,
  validation,
  formulaProblems,
  checking,
  onChange,
}: FieldsTableProps) {
  const { t } = useLingui();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = fields.findIndex((f) => f.uid === active.id);
    const to = fields.findIndex((f) => f.uid === over.id);
    onChange(arrayMove(fields, from, to));
  }

  const update = (uid: string, changes: Partial<DraftField>) =>
    onChange(
      fields.map((f) => {
        if (f.uid !== uid) return f;
        const next = { ...f, ...changes };
        if (changes.label !== undefined && f.keyTouched === false) {
          next.key = keyFromLabel(
            changes.label,
            fields.filter((o) => o.uid !== uid).map((o) => o.key),
          );
        }
        return next;
      }),
    );

  return (
    <div
      role="region"
      aria-label={t`System fields`}
      className="rounded-md border border-border-faint"
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={onDragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable: t`To pick up a field, press space or enter. Use the arrow keys to move it, space or enter to drop it, escape to cancel.`,
          },
        }}
      >
        <SortableContext items={fields.map((f) => f.uid)} strategy={verticalListSortingStrategy}>
          <table className="w-full table-fixed border-collapse @max-[640px]:block">
            <thead className="@max-[640px]:hidden">
              <tr className="bg-surface-inset text-left font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]">
                <th className="w-8 p-2">
                  <span className="sr-only">
                    <Trans>Reorder</Trans>
                  </span>
                </th>
                <th className="w-10 p-2">
                  <span className="sr-only">
                    <Trans>Details</Trans>
                  </span>
                </th>
                <th className="p-2">
                  <Trans>Label</Trans>
                </th>
                <th className="w-36 p-2">
                  <Trans>Type</Trans>
                </th>
                <th className="w-36 p-2">
                  <Trans>Role</Trans>
                </th>
                <th className="w-36 p-2">
                  <Trans>Group</Trans>
                </th>
                <th className="w-10 p-2">
                  <span className="sr-only">
                    <Trans>Remove</Trans>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="@max-[640px]:block">
              {fields.map((field) => (
                <FieldRow
                  key={field.uid}
                  field={field}
                  groups={groups}
                  problems={{
                    field: validation.fields.get(field.uid),
                    formula: formulaProblems.get(field.uid),
                    checking,
                  }}
                  onChange={(changes) => update(field.uid, changes)}
                  onRemove={() => onChange(fields.filter((f) => f.uid !== field.uid))}
                />
              ))}
            </tbody>
          </table>
        </SortableContext>
      </DndContext>
    </div>
  );
}
