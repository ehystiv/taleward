import { useLingui } from '@lingui/react/macro';
import { Check, Search, X } from 'lucide-react';
import { useState } from 'react';
import { iconButton, label, textInput } from '../../components/styles';
import { useEntities } from '../entities/api';

interface PickerProps {
  id: string;
  label: string;
  /** Places that cannot be chosen, e.g. the place being edited. */
  hidden?: string[];
  /** Called when the picker is first used, so costly data can load lazily. */
  onOpen?: () => void;
}

interface OptionsProps extends PickerProps {
  selected: string[];
  /** Label of the option that clears the choice; single pickers only. */
  noneLabel?: string;
  onPick: (id: string | null) => void;
}

/** A search box over a list of places; picking a place calls `onPick`. */
function PlaceOptions({
  id,
  label: text,
  hidden = [],
  selected,
  noneLabel,
  onPick,
  onOpen,
}: OptionsProps) {
  const { t } = useLingui();
  const places = useEntities('place').data ?? [];
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = places.filter(
    (p) => !hidden.includes(p.id) && p.name.toLowerCase().includes(needle),
  );
  const option = (key: string, name: string, picked: boolean, placeId: string | null) => (
    <li key={key}>
      <button
        type="button"
        aria-pressed={picked}
        onClick={() => onPick(placeId)}
        className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left hover:bg-active-bg aria-pressed:text-gold-light"
      >
        <Check aria-hidden="true" size={14} className={picked ? '' : 'invisible'} />
        {name}
      </button>
    </li>
  );
  return (
    <div className="flex flex-col gap-1" onFocus={onOpen} onPointerEnter={onOpen}>
      <label htmlFor={id} className={label}>
        {text}
      </label>
      <div className="flex items-center gap-2 rounded-sm border border-border-subtle bg-surface-inset px-3 focus-within:border-gold focus-within:ring-1 focus-within:ring-gold">
        <Search aria-hidden="true" size={14} className="text-text-muted" />
        <input
          id={id}
          type="search"
          className={`${textInput} border-0 bg-transparent px-0`}
          placeholder={t`Search places`}
          autoComplete="off"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <ul
        aria-label={t`Places`}
        className="max-h-40 overflow-y-auto rounded-sm border border-border-faint"
      >
        {noneLabel && !needle && option('none', noneLabel, selected.length === 0, null)}
        {shown.map((p) => option(p.id, p.name, selected.includes(p.id), p.id))}
        {shown.length === 0 && (
          <li className="px-2 py-1 italic text-text-muted">{t`No places match your search.`}</li>
        )}
      </ul>
    </div>
  );
}

/** Picks at most one place; "None" clears it. */
export function PlacePicker({
  value,
  onChange,
  ...rest
}: PickerProps & { value: string | null; onChange: (id: string | null) => void }) {
  const { t } = useLingui();
  return (
    <PlaceOptions
      {...rest}
      selected={value ? [value] : []}
      noneLabel={t({ message: 'None', context: 'no parent place' })}
      onPick={onChange}
    />
  );
}

/** Picks any number of places, shown as removable chips below the list. */
export function PlacesPicker({
  value,
  onChange,
  ...rest
}: PickerProps & { value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useLingui();
  const places = useEntities('place').data ?? [];
  const chosen = value.flatMap((id) => places.find((p) => p.id === id) ?? []);
  const toggle = (id: string | null) =>
    id && onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="flex flex-col gap-2">
      <PlaceOptions {...rest} selected={value} onPick={toggle} />
      {chosen.length > 0 && (
        <ul aria-label={t`Chosen places`} className="flex flex-wrap gap-2">
          {chosen.map((p) => (
            <li
              key={p.id}
              className="inline-flex items-center gap-1 rounded-full border border-border-subtle pl-3 text-sm"
            >
              {p.name}
              <button
                type="button"
                className={`${iconButton} !size-6`}
                aria-label={t`Remove ${p.name}`}
                onClick={() => toggle(p.id)}
              >
                <X aria-hidden="true" size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
