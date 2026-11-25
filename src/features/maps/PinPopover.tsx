import { useLingui } from '@lingui/react/macro';
import { MapPin, X } from 'lucide-react';
import { useState, type RefObject } from 'react';
import { ColorSwatches } from '../../components/section/ColorSwatches';
import { textInput } from '../../components/styles';
import { docFromText, docToText } from '../entities/doc';
import { useEntity, useSearchEntities } from '../entities/api';
import { useMaps, useRemovePin, useUpdatePin } from './api';
import type { MapCanvasHandle } from './canvas/MapCanvas';
import type { Pin } from './canvas/types';
import { Field, Segmented, ToggleSwitch } from './controls';
import { IconPicker } from './mapIcons';
import { ObjectPopover } from './ObjectPopover';
import { useFlusher } from '../entities/autosave';
import { useDraft } from './useDraft';

type LinkKind = 'none' | 'entity' | 'map';

interface PinPopoverProps {
  pin: Pin;
  canvas: RefObject<MapCanvasHandle | null>;
  onClose: () => void;
}

/** Finds an entity by name and shows the chosen one. */
function EntityPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const { t } = useLingui();
  const [query, setQuery] = useState('');
  const chosen = useEntity(value).data;
  const hits = useSearchEntities(query).data ?? [];
  if (value) {
    return (
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">{chosen?.name ?? '…'}</span>
        <button
          type="button"
          className="text-text-muted hover:text-gold-light"
          aria-label={t`Remove link`}
          onClick={() => onChange(null)}
        >
          <X aria-hidden="true" size={16} />
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <input
        type="search"
        className={textInput}
        aria-label={t`Search entities`}
        placeholder={t`Search`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && (
        <ul className="max-h-28 overflow-y-auto">
          {hits.slice(0, 8).map((hit) => (
            <li key={hit.id}>
              <button
                type="button"
                className="w-full truncate rounded-sm px-2 py-1 text-left hover:bg-active-bg"
                onClick={() => onChange(hit.id)}
              >
                {hit.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Color, icon, description, link target and visibility of a pin; saved when the popover closes. */
export function PinPopover({ pin, canvas, onClose }: PinPopoverProps) {
  const { t } = useLingui();
  const update = useUpdatePin();
  const remove = useRemovePin();
  const otherMaps = (useMaps().data ?? []).filter((m) => m.id !== pin.mapId);
  const { draft, patch, dirty, claim } = useDraft({
    label: pin.label ?? '',
    color: pin.color,
    icon: pin.icon,
    text: docToText(pin.body),
    linkKind: (pin.targetEntityId ? 'entity' : pin.targetMapId ? 'map' : 'none') as LinkKind,
    targetEntityId: pin.targetEntityId,
    targetMapId: pin.targetMapId,
    hidden: pin.hidden,
  });

  const commit = () => {
    if (dirty && claim()) {
      void update
        .mutateAsync({
          id: pin.id,
          input: {
            kind: pin.kind,
            x: pin.x,
            y: pin.y,
            scale: pin.scale,
            color: draft.color,
            icon: draft.icon,
            hidden: draft.hidden,
            label: draft.label.trim() || null,
            body: docFromText(draft.text),
            targetEntityId: draft.linkKind === 'entity' ? draft.targetEntityId : null,
            targetMapId: draft.linkKind === 'map' ? draft.targetMapId : null,
          },
        })
        .catch(() => {});
    }
  };
  const close = () => {
    commit();
    onClose();
  };
  useFlusher(commit);

  return (
    <ObjectPopover
      canvas={canvas}
      at={{ x: pin.x ?? 0, y: pin.y ?? 0 }}
      title={t`Pin`}
      icon={<MapPin aria-hidden="true" />}
      onClose={close}
      onDelete={() => {
        remove.mutate(pin.id);
        onClose();
      }}
    >
      <Field id="pin-label" title={t`Label`}>
        <input
          id="pin-label"
          className={textInput}
          value={draft.label}
          onChange={(e) => patch({ label: e.target.value })}
        />
      </Field>
      <ColorSwatches name="pin-color" value={draft.color} onChange={(color) => patch({ color })} />
      <Field title={t`Icon`}>
        <IconPicker allowNone value={draft.icon} onChange={(icon) => patch({ icon })} />
      </Field>
      <Field id="pin-text" title={t`Description`}>
        <textarea
          id="pin-text"
          rows={3}
          className={textInput}
          value={draft.text}
          onChange={(e) => patch({ text: e.target.value })}
        />
      </Field>
      <Field title={t`Links to`}>
        <Segmented
          label={t`Links to`}
          value={draft.linkKind}
          options={[
            { value: 'none', label: t`Nothing` },
            { value: 'entity', label: t`Entity` },
            { value: 'map', label: t`Map` },
          ]}
          onChange={(linkKind) => patch({ linkKind })}
        />
        {draft.linkKind === 'entity' && (
          <EntityPicker
            value={draft.targetEntityId}
            onChange={(targetEntityId) => patch({ targetEntityId })}
          />
        )}
        {draft.linkKind === 'map' && (
          <select
            aria-label={t`Map`}
            className={textInput}
            value={draft.targetMapId ?? ''}
            onChange={(e) => patch({ targetMapId: e.target.value || null })}
          >
            <option value="">{t`Choose a map`}</option>
            {otherMaps.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <ToggleSwitch
        label={t`Hidden from players`}
        checked={draft.hidden}
        onChange={(hidden) => patch({ hidden })}
      />
    </ObjectPopover>
  );
}
