import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useLingui } from '@lingui/react/macro';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { BoxColor, ExtraBox } from '../../bindings';
import { ghostButton, iconButton, label, textInput } from '../../components/styles';
import { boxColors, boxToken } from './boxColors';

interface ExtraBoxesEditorProps {
  boxes: ExtraBox[];
  onChange: (boxes: ExtraBox[]) => void;
}

function BoxRow({
  box,
  onChange,
  onRemove,
}: {
  box: ExtraBox;
  onChange: (changes: Partial<ExtraBox>) => void;
  onRemove: () => void;
}) {
  const { t, i18n } = useLingui();
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition } =
    useSortable({ id: box.id });
  const name = box.title.trim() || t`untitled`;
  const style = {
    '--c': boxToken(box.color),
    transform: CSS.Translate.toString(transform),
    transition,
  } as CSSProperties;
  return (
    <div
      ref={setNodeRef}
      role="group"
      aria-label={t`Box ${name}`}
      style={style}
      className="flex gap-2 rounded-md border border-l-[3px] border-border-subtle border-l-[var(--c)] bg-surface p-3"
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={t`Reorder box ${name}`}
        className="cursor-grab touch-none self-start text-text-muted hover:text-gold-light"
      >
        <GripVertical aria-hidden="true" size={16} />
      </button>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`box-title-${box.id}`} className={label}>{t`Box title`}</label>
          <input
            id={`box-title-${box.id}`}
            className={textInput}
            value={box.title}
            autoComplete="off"
            onChange={(e) => onChange({ title: e.target.value })}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`box-text-${box.id}`} className={label}>{t`Box text`}</label>
          <textarea
            id={`box-text-${box.id}`}
            rows={3}
            className={textInput}
            value={box.text}
            onChange={(e) => onChange({ text: e.target.value })}
          />
        </div>
        <fieldset className="m-0 flex flex-wrap items-center gap-2 border-0 p-0">
          <legend className={`${label} mb-1 p-0`}>{t`Color`}</legend>
          {boxColors.map(({ color, name: colorName, token }) => (
            <label key={color} className="cursor-pointer">
              <input
                type="radio"
                name={`box-color-${box.id}`}
                className="peer sr-only"
                aria-label={i18n._(colorName)}
                checked={box.color === color}
                onChange={() => onChange({ color })}
              />
              <span
                style={{ background: token }}
                className="block size-6 rounded-full border-2 border-transparent peer-checked:border-text peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-gold"
              />
            </label>
          ))}
        </fieldset>
      </div>
      <button
        type="button"
        className={`${iconButton} self-start`}
        aria-label={t`Remove box ${name}`}
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

const newBox = (): ExtraBox => ({
  id: crypto.randomUUID(),
  title: '',
  text: '',
  color: 'blue' satisfies BoxColor,
});

export function ExtraBoxesEditor({ boxes, onChange }: ExtraBoxesEditorProps) {
  const { t } = useLingui();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = boxes.findIndex((b) => b.id === active.id);
    const to = boxes.findIndex((b) => b.id === over.id);
    onChange(arrayMove(boxes, from, to));
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={label}>{t`Extra boxes`}</div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={boxes.map((b) => b.id)} strategy={verticalListSortingStrategy}>
          {boxes.map((box) => (
            <BoxRow
              key={box.id}
              box={box}
              onChange={(changes) =>
                onChange(boxes.map((b) => (b.id === box.id ? { ...b, ...changes } : b)))
              }
              onRemove={() => onChange(boxes.filter((b) => b.id !== box.id))}
            />
          ))}
        </SortableContext>
      </DndContext>
      <button
        type="button"
        className={`${ghostButton} self-start`}
        onClick={() => onChange([...boxes, newBox()])}
      >
        <Plus aria-hidden="true" size={16} />
        {t`Add box`}
      </button>
    </div>
  );
}
