import { useLingui } from '@lingui/react/macro';
import { DoorOpen } from 'lucide-react';
import type { RefObject } from 'react';
import { Select } from '../../components/Select';
import { useMaps, useRemovePin, useUpdatePin } from './api';
import type { MapCanvasHandle } from './canvas/MapCanvas';
import type { Pin } from './canvas/types';
import { Field, ToggleSwitch } from './controls';
import { IconPicker } from './mapIcons';
import { ObjectPopover } from './ObjectPopover';
import { useFlusher } from '../entities/autosave';
import { useDraft } from './useDraft';

const DEFAULT_ICON = 'door';

interface LinkPopoverProps {
  link: Pin;
  canvas: RefObject<MapCanvasHandle | null>;
  /** Called once the popover has saved (or dropped) the link and closed. */
  onClose: () => void;
}

/** Target map, icon, size and visibility of a map link; a link without a target is removed. */
export function LinkPopover({ link, canvas, onClose }: LinkPopoverProps) {
  const { t } = useLingui();
  const update = useUpdatePin();
  const remove = useRemovePin();
  const otherMaps = (useMaps().data ?? []).filter((m) => m.id !== link.mapId);
  const { draft, patch, dirty } = useDraft({
    targetMapId: link.targetMapId,
    icon: link.icon ?? DEFAULT_ICON,
    scale: link.scale ?? 1,
    hidden: link.hidden,
  });

  const save = () => {
    if (draft.targetMapId && dirty) {
      void update
        .mutateAsync({
          id: link.id,
          input: {
            kind: 'link',
            x: link.x,
            y: link.y,
            color: link.color,
            label: link.label,
            body: link.body,
            ...draft,
          },
        })
        .catch(() => {});
    }
  };
  const close = () => {
    if (draft.targetMapId) save();
    else remove.mutate(link.id);
    onClose();
  };
  // Closing the window only saves; a link without a target is removed when its popover closes.
  useFlusher(save);

  return (
    <ObjectPopover
      canvas={canvas}
      at={{ x: link.x ?? 0, y: link.y ?? 0 }}
      title={t`Map link`}
      icon={<DoorOpen aria-hidden="true" />}
      onClose={close}
      onDelete={() => {
        remove.mutate(link.id);
        onClose();
      }}
    >
      <Field id="link-target" title={t`Leads to`}>
        <Select
          id="link-target"
          value={draft.targetMapId ?? ''}
          onChange={(v) => patch({ targetMapId: v || null })}
          options={[
            { value: '', label: t`Choose a map` },
            ...otherMaps.map((m) => ({ value: m.id, label: m.name })),
          ]}
        />
        {!draft.targetMapId && (
          <p className="text-sm text-text-muted">{t`Without a destination map the link is removed when you close.`}</p>
        )}
      </Field>
      <Field title={t`Icon`}>
        <IconPicker value={draft.icon} onChange={(icon) => patch({ icon: icon ?? DEFAULT_ICON })} />
      </Field>
      <Field id="link-size" title={t`Size`}>
        <input
          id="link-size"
          type="range"
          min={0.5}
          max={3}
          step={0.25}
          value={draft.scale}
          onChange={(e) => patch({ scale: Number(e.target.value) })}
        />
      </Field>
      <ToggleSwitch
        label={t`Hidden from players`}
        checked={draft.hidden}
        onChange={(hidden) => patch({ hidden })}
      />
      <p className="text-sm text-text-muted">{t`Double-click the link on the map to open the other map.`}</p>
    </ObjectPopover>
  );
}
