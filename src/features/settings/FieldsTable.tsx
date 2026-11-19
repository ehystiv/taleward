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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Trans, useLingui } from '@lingui/react/macro';
import { CircleAlert, GripVertical, X } from 'lucide-react';
import type { FieldRole, FieldType } from '../../bindings';
import { iconButton } from '../../components/styles';
import type { DraftField, FieldProblem, Validation } from './validation';

const FIELD_TYPES: FieldType[] = ['number', 'modifier', 'text', 'dice', 'bool'];

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:outline-none aria-invalid:border-danger';

interface FieldsTableProps {
  fields: DraftField[];
  validation: Validation;
  onChange: (fields: DraftField[]) => void;
}

export function FieldsTable({ fields, validation, onChange }: FieldsTableProps) {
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
    onChange(fields.map((f) => (f.uid === uid ? { ...f, ...changes } : f)));

  return (
    <div
      role="region"
      aria-label={t`System fields`}
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-border-faint"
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
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="bg-surface-inset text-left font-display text-xs tracking-[0.08em] text-text-muted [font-variant:small-caps]">
                <th className="w-8 p-2">
                  <span className="sr-only">
                    <Trans>Reorder</Trans>
                  </span>
                </th>
                <th className="p-2">
                  <Trans>Key</Trans>
                </th>
                <th className="p-2">
                  <Trans>Label</Trans>
                </th>
                <th className="p-2">
                  <Trans>Type</Trans>
                </th>
                <th className="p-2">
                  <Trans>Role</Trans>
                </th>
                <th className="p-2">
                  <Trans>Group</Trans>
                </th>
                <th className="w-10 p-2">
                  <span className="sr-only">
                    <Trans>Remove</Trans>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {fields.map((field) => (
                <FieldRow
                  key={field.uid}
                  field={field}
                  problem={validation.fields.get(field.uid)}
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

interface FieldRowProps {
  field: DraftField;
  problem: FieldProblem | undefined;
  onChange: (changes: Partial<DraftField>) => void;
  onRemove: () => void;
}

function FieldRow({ field, problem, onChange, onRemove }: FieldRowProps) {
  const { t } = useLingui();
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } =
    useSortable({ id: field.uid });
  const name = field.label || field.key;
  const errorId = `error-${field.uid}`;
  const keyProblem = problem && problem !== 'duplicateRole';
  const roleProblem = problem === 'duplicateRole';

  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className="border-t border-border-faint align-top"
    >
      <td className="p-2 pt-3">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t`Reorder ${name}`}
          className="cursor-grab touch-none text-text-muted hover:text-gold-light"
        >
          <GripVertical aria-hidden="true" size={16} />
        </button>
      </td>
      <td className="p-2">
        <input
          aria-label={t`Key`}
          className={`${input} font-num text-xs`}
          value={field.key}
          aria-invalid={keyProblem || undefined}
          aria-describedby={keyProblem ? errorId : undefined}
          onChange={(e) => onChange({ key: e.target.value })}
        />
        {keyProblem && <Problem id={errorId} problem={problem} />}
      </td>
      <td className="p-2">
        <input
          aria-label={t`Label`}
          className={input}
          value={field.label}
          onChange={(e) => onChange({ label: e.target.value })}
        />
      </td>
      <td className="p-2">
        <select
          aria-label={t`Type`}
          className={input}
          value={field.type}
          onChange={(e) => onChange({ type: e.target.value as FieldType })}
        >
          {FIELD_TYPES.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </td>
      <td className="p-2">
        <select
          aria-label={t`Role`}
          className={input}
          value={field.role}
          aria-invalid={roleProblem || undefined}
          aria-describedby={roleProblem ? errorId : undefined}
          onChange={(e) => onChange({ role: e.target.value as FieldRole | '' })}
        >
          <option value="">—</option>
          <option value="hp">{t`HP`}</option>
          <option value="initiative">{t`Initiative`}</option>
        </select>
        {roleProblem && <Problem id={errorId} problem={problem} />}
      </td>
      <td className="p-2">
        <input
          aria-label={t`Group`}
          className={input}
          value={field.group}
          onChange={(e) => onChange({ group: e.target.value })}
        />
      </td>
      <td className="p-2">
        <button
          type="button"
          className={iconButton}
          aria-label={t`Remove field ${name}`}
          onClick={onRemove}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </td>
    </tr>
  );
}

function Problem({ id, problem }: { id: string; problem: FieldProblem }) {
  return (
    <p id={id} role="alert" className="mt-1 flex items-center gap-1 text-xs text-danger">
      <CircleAlert aria-hidden="true" size={12} />
      {problem === 'emptyKey' && <Trans>Key is required.</Trans>}
      {problem === 'badKey' && <Trans>Use only letters, digits and _.</Trans>}
      {problem === 'duplicateKey' && <Trans>Key already used.</Trans>}
      {problem === 'duplicateRole' && <Trans>Another field already has this role.</Trans>}
    </p>
  );
}
