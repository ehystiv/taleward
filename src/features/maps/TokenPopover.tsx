import { useLingui } from '@lingui/react/macro';
import { ExternalLink, CircleUser } from 'lucide-react';
import type { RefObject } from 'react';
import type { Alignment } from '../../bindings';
import { ghostButton, textInput } from '../../components/styles';
import { useOpenEntity } from '../entities/useOpenEntity';
import { useRemoveToken, useUpdateToken } from './api';
import type { MapCanvasHandle } from './canvas/MapCanvas';
import type { EntitySummary, Token } from './canvas/types';
import { Field, Segmented, ToggleSwitch } from './controls';
import { ObjectPopover } from './ObjectPopover';
import { useFlusher } from '../entities/autosave';
import { useDraft } from './useDraft';

interface TokenPopoverProps {
  token: Token;
  /** The NPC or item the token stands for. */
  entity: EntitySummary | undefined;
  canvas: RefObject<MapCanvasHandle | null>;
  onClose: () => void;
}

const SIZES = [1, 2, 3, 4];

/** Label, size, alignment and visibility of a token; saved when the popover closes. */
export function TokenPopover({ token, entity, canvas, onClose }: TokenPopoverProps) {
  const { t } = useLingui();
  const update = useUpdateToken();
  const remove = useRemoveToken();
  const openEntity = useOpenEntity();
  const { draft, patch, dirty } = useDraft({
    label: token.label ?? '',
    size: token.size,
    alignment: token.alignment,
    hidden: token.hidden,
  });

  const commit = () => {
    if (dirty) {
      void update
        .mutateAsync({
          id: token.id,
          input: {
            entityId: token.entityId,
            x: token.x,
            y: token.y,
            ...draft,
            label: draft.label.trim() || null,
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

  const alignments: { value: Alignment; label: string }[] = [
    { value: 'ally', label: t`Ally` },
    { value: 'neutral', label: t`Neutral` },
    { value: 'enemy', label: t`Enemy` },
  ];

  return (
    <ObjectPopover
      canvas={canvas}
      at={{ x: token.x ?? 0, y: token.y ?? 0 }}
      title={entity?.name ?? t`Token`}
      icon={<CircleUser aria-hidden="true" />}
      onClose={close}
      onDelete={() => {
        remove.mutate(token.id);
        onClose();
      }}
      deleteLabel={t`Remove`}
    >
      <Field id="token-label" title={t`Label`}>
        <input
          id="token-label"
          className={textInput}
          value={draft.label}
          placeholder={entity?.name}
          onChange={(e) => patch({ label: e.target.value })}
        />
      </Field>
      <Field title={t({ message: `Size`, context: `token` })}>
        <Segmented
          label={t`Token size`}
          value={draft.size}
          options={SIZES.map((n) => ({ value: n, label: `${n}×${n}` }))}
          onChange={(size) => patch({ size })}
        />
      </Field>
      <Field title={t`Alignment`}>
        <Segmented
          label={t`Alignment`}
          value={draft.alignment}
          options={alignments}
          onChange={(alignment) => patch({ alignment })}
        />
      </Field>
      <ToggleSwitch
        label={t`Hidden from players`}
        checked={draft.hidden}
        onChange={(hidden) => patch({ hidden })}
      />
      {entity && (
        <button
          type="button"
          className={`${ghostButton} self-start`}
          onClick={() => {
            close();
            openEntity(entity);
          }}
        >
          <ExternalLink aria-hidden="true" size={14} />
          {t`Open sheet`}
        </button>
      )}
    </ObjectPopover>
  );
}
