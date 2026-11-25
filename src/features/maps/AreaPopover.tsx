import { useLingui } from '@lingui/react/macro';
import { SquareDashed } from 'lucide-react';
import type { RefObject } from 'react';
import { textInput } from '../../components/styles';
import { useRemoveArea, useUpdateArea } from './api';
import type { MapCanvasHandle } from './canvas/MapCanvas';
import type { Area } from './canvas/types';
import { Field } from './controls';
import { ObjectPopover } from './ObjectPopover';
import { useFlusher } from '../entities/autosave';
import { useDraft } from './useDraft';

interface AreaPopoverProps {
  area: Area;
  canvas: RefObject<MapCanvasHandle | null>;
  onClose: () => void;
}

/** The description of a text area; saved when the popover closes. */
export function AreaPopover({ area, canvas, onClose }: AreaPopoverProps) {
  const { t } = useLingui();
  const update = useUpdateArea();
  const remove = useRemoveArea();
  const { draft, patch, dirty, claim } = useDraft({ body: area.body ?? '' });
  const { x, y, w } = area.rect;

  const commit = () => {
    if (dirty && claim()) {
      void update
        .mutateAsync({ id: area.id, input: { rect: area.rect, body: draft.body || null } })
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
      at={{ x: (x ?? 0) + (w ?? 0), y: y ?? 0 }}
      title={t`Text area`}
      icon={<SquareDashed aria-hidden="true" />}
      onClose={close}
      onDelete={() => {
        remove.mutate(area.id);
        onClose();
      }}
    >
      <Field id="area-body" title={t`Description`}>
        <textarea
          id="area-body"
          rows={4}
          className={textInput}
          value={draft.body}
          onChange={(e) => patch({ body: e.target.value })}
        />
      </Field>
    </ObjectPopover>
  );
}
