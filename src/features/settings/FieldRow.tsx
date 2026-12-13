import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLingui } from '@lingui/react/macro';
import { ChevronDown, ChevronRight, GripVertical, X } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import type { FieldRole } from '../../bindings';
import { iconButton } from '../../components/styles';
import { FieldDetails, FieldProblemMessage } from './FieldDetails';
import { Select } from '../../components/Select';
import { FieldTypeSelect } from './FieldTypeSelect';
import type { DraftField, DraftGroup, RowProblems } from './validation';

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:ring-1 focus:ring-gold focus:outline-none aria-invalid:border-danger';

interface FieldRowProps {
  field: DraftField;
  groups: DraftGroup[];
  problems: RowProblems;
  onChange: (changes: Partial<DraftField>) => void;
  onRemove: () => void;
}

/** Column titles are in the table head; the head is hidden in narrow layouts. */
function NarrowLabel({ children }: { children: ReactNode }) {
  return <span className="mb-1 block text-xs text-text-muted @[640px]:hidden">{children}</span>;
}

export function FieldRow({ field, groups, problems, onChange, onRemove }: FieldRowProps) {
  const problem = problems.field;
  const { t } = useLingui();
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: field.uid });
  const name = field.label || field.key;
  const errorId = `error-${field.uid}`;
  const roleProblem = problem === 'duplicateRole';
  const groupProblem = problem === 'unknownGroup';
  const [open, setOpen] = useState(false);
  const detailsId = `details-${field.uid}`;
  const flagged = (problem !== undefined || problems.formula !== undefined) && !open;
  const toggleLabel = flagged ? t`Details for ${name}, has an error` : t`Details for ${name}`;

  return (
    <Fragment>
      <tr
        ref={setNodeRef}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className="border-t border-border-faint align-top @max-[640px]:grid @max-[640px]:grid-cols-[2rem_2.5rem_repeat(3,minmax(0,1fr))_2.5rem]"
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
          <button
            type="button"
            className={`${iconButton} relative`}
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={open}
            aria-controls={detailsId}
            onClick={() => setOpen(!open)}
          >
            {open ? (
              <ChevronDown aria-hidden="true" size={16} />
            ) : (
              <ChevronRight aria-hidden="true" size={16} />
            )}
            {flagged && (
              <span
                aria-hidden="true"
                className="absolute right-0.5 top-0.5 size-2 rounded-full bg-danger"
              />
            )}
          </button>
        </td>
        <td className="p-2 @max-[640px]:col-span-3">
          <input
            aria-label={t`Label`}
            className={input}
            value={field.label}
            onChange={(e) => onChange({ label: e.target.value })}
          />
        </td>
        <td className="p-2 @max-[640px]:col-span-3 @max-[640px]:col-start-1">
          <NarrowLabel>{t`Type`}</NarrowLabel>
          <FieldTypeSelect value={field.type} onChange={onChange} />
        </td>
        <td className="p-2 @max-[640px]:col-start-4">
          <NarrowLabel>{t`Role`}</NarrowLabel>
          <Select
            aria-label={t`Role`}
            value={field.role}
            aria-invalid={roleProblem || undefined}
            aria-describedby={roleProblem ? errorId : undefined}
            onChange={(v) => onChange({ role: v as FieldRole | '' })}
            options={[
              { value: '', label: t`None` },
              { value: 'hp', label: t`HP (hit points)` },
              { value: 'initiative', label: t`Initiative` },
            ]}
          />
          {roleProblem && <FieldProblemMessage id={errorId} problem={problem} />}
        </td>
        <td className="p-2 @max-[640px]:col-start-5">
          <NarrowLabel>{t`Group`}</NarrowLabel>
          <Select
            aria-label={t`Group`}
            value={field.group}
            aria-invalid={groupProblem || undefined}
            aria-describedby={groupProblem ? errorId : undefined}
            onChange={(v) => onChange({ group: v })}
            options={[
              { value: '', label: t`No group` },
              // A group has no id until it is labeled; it cannot be chosen yet.
              ...groups.filter((g) => g.id).map((g) => ({ value: g.id, label: g.label || g.id })),
            ]}
          />
          {groupProblem && <FieldProblemMessage id={errorId} problem={problem} />}
        </td>
        <td className="p-2 @max-[640px]:col-start-6 @max-[640px]:row-start-1">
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
      {/* Collapsed while dragging so the details do not stay behind their field. */}
      {open && !isDragging && (
        <tr id={detailsId} className="bg-surface-inset/40 @max-[640px]:block">
          <td colSpan={7} className="p-3 @max-[640px]:block">
            <FieldDetails field={field} problems={problems} onChange={onChange} />
          </td>
        </tr>
      )}
    </Fragment>
  );
}
