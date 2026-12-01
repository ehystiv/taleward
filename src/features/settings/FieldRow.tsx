import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLingui } from '@lingui/react/macro';
import { ChevronDown, ChevronRight, GripVertical, X } from 'lucide-react';
import { Fragment, useState } from 'react';
import type { FieldRole, FieldType } from '../../bindings';
import { iconButton } from '../../components/styles';
import { FieldDetails, FieldProblemMessage } from './FieldDetails';
import type { DraftField, DraftGroup, FieldProblem } from './validation';

const KEY_PROBLEMS: FieldProblem[] = ['emptyKey', 'badKey', 'duplicateKey'];

const FIELD_TYPES: FieldType[] = ['number', 'modifier', 'text', 'dice', 'bool'];

const input =
  'w-full min-w-0 rounded-sm border border-border-subtle bg-surface-inset px-2 py-1.5 text-sm text-text focus:border-gold focus:outline-none aria-invalid:border-danger';

interface FieldRowProps {
  field: DraftField;
  groups: DraftGroup[];
  problem: FieldProblem | undefined;
  onChange: (changes: Partial<DraftField>) => void;
  onRemove: () => void;
}

export function FieldRow({ field, groups, problem, onChange, onRemove }: FieldRowProps) {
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
  const keyProblem = problem && KEY_PROBLEMS.includes(problem);
  const roleProblem = problem === 'duplicateRole';
  const groupProblem = problem === 'unknownGroup';
  const [open, setOpen] = useState(false);
  const detailsId = `details-${field.uid}`;
  const flagged = problem !== undefined && !open;
  const toggleLabel = flagged ? t`Details for ${name}, has an error` : t`Details for ${name}`;

  return (
    <Fragment>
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
          <button
            type="button"
            className={`${iconButton} relative`}
            aria-label={toggleLabel}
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
        <td className="p-2">
          <input
            aria-label={t`Key`}
            className={`${input} font-num text-xs`}
            value={field.key}
            aria-invalid={keyProblem || undefined}
            aria-describedby={keyProblem ? errorId : undefined}
            onChange={(e) => onChange({ key: e.target.value })}
          />
          {keyProblem && <FieldProblemMessage id={errorId} problem={problem} />}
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
            onChange={(e) => {
              const type = e.target.value as FieldType;
              // Bounds only exist on number types; stale ones would block Save with hidden inputs.
              onChange(
                type === 'number' || type === 'modifier' ? { type } : { type, min: '', max: '' },
              );
            }}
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
          {roleProblem && <FieldProblemMessage id={errorId} problem={problem} />}
        </td>
        <td className="p-2">
          <select
            aria-label={t`Group`}
            className={input}
            value={field.group}
            aria-invalid={groupProblem || undefined}
            aria-describedby={groupProblem ? errorId : undefined}
            onChange={(e) => onChange({ group: e.target.value })}
          >
            <option value="">{t`No group`}</option>
            {/* A group has no id until it is labeled; it cannot be chosen yet. */}
            {groups
              .filter((g) => g.id)
              .map((g) => (
                <option key={g.uid} value={g.id}>
                  {g.label || g.id}
                </option>
              ))}
          </select>
          {groupProblem && <FieldProblemMessage id={errorId} problem={problem} />}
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
      {/* Collapsed while dragging so the details do not stay behind their field. */}
      {open && !isDragging && (
        <tr id={detailsId} className="bg-surface-inset/40">
          <td colSpan={8} className="py-3 pl-[68px] pr-4">
            <FieldDetails field={field} problem={problem} onChange={onChange} />
          </td>
        </tr>
      )}
    </Fragment>
  );
}
