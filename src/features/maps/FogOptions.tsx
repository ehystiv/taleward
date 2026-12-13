import { useLingui } from '@lingui/react/macro';
import { Cloud, Eye, EyeOff, Paintbrush, Square, Sun } from 'lucide-react';
import { Popover } from 'radix-ui';
import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ghostButton } from '../../components/styles';
import type { FogMode } from '../../bindings';
import type { FogBrush, MapTool } from './canvas/types';
import { Field, Segmented } from './controls';

export const MIN_BRUSH = 20;
export const MAX_BRUSH = 400;

interface FogOptionsProps {
  tool: MapTool;
  brush: FogBrush;
  onBrush: (brush: FogBrush) => void;
  onFill: (mode: FogMode) => void;
  /** The toolbar buttons the popover is anchored to. */
  children: ReactNode;
}

/** Options of the fog tools; open while one of them is active. */
export function FogOptions({ tool, brush, onBrush, onFill, children }: FogOptionsProps) {
  const { t } = useLingui();
  const [confirm, setConfirm] = useState<FogMode | null>(null);
  const isBrush = tool === 'fog-brush';
  const label = isBrush ? t`Fog brush` : t`Fog rectangle`;

  return (
    <>
      <Popover.Root open={isBrush || tool === 'fog-rect'}>
        <Popover.Anchor asChild>
          <div className="flex flex-col">{children}</div>
        </Popover.Anchor>
        <Popover.Portal>
          <Popover.Content
            data-tool-panel
            aria-label={label}
            side="right"
            align="start"
            sideOffset={12}
            collisionPadding={12}
            // Clicks on the map paint the fog; they must not dismiss the options.
            onInteractOutside={(e) => e.preventDefault()}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="z-30 flex w-72 flex-col gap-3 rounded-md border border-gold/40 bg-surface-modal p-4 shadow-2xl"
          >
            <h3 className="flex items-center gap-2 font-display text-gold">
              {isBrush ? (
                <Paintbrush aria-hidden="true" size={16} />
              ) : (
                <Square aria-hidden="true" size={16} />
              )}
              {label}
            </h3>
            {isBrush && (
              <Field id="fog-size" title={t`Brush size`}>
                <div className="flex items-center gap-3">
                  <input
                    id="fog-size"
                    type="range"
                    className="flex-1"
                    min={MIN_BRUSH}
                    max={MAX_BRUSH}
                    value={brush.radius}
                    onChange={(e) => onBrush({ ...brush, radius: Number(e.target.value) })}
                  />
                  <span className="font-mono text-sm text-text-secondary">{brush.radius} px</span>
                </div>
              </Field>
            )}
            <Segmented
              label={t`Fog mode`}
              value={brush.mode}
              options={[
                {
                  value: 'reveal',
                  label: (
                    <>
                      <Eye aria-hidden="true" size={14} />
                      {t`Reveal`}
                    </>
                  ),
                },
                {
                  value: 'cover',
                  label: (
                    <>
                      <EyeOff aria-hidden="true" size={14} />
                      {t`Cover`}
                    </>
                  ),
                },
              ]}
              onChange={(mode) => onBrush({ ...brush, mode })}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`${ghostButton} justify-center px-2`}
                onClick={() => setConfirm('cover')}
              >
                <Cloud aria-hidden="true" size={14} />
                {t`Cover all`}
              </button>
              <button
                type="button"
                className={`${ghostButton} justify-center px-2`}
                onClick={() => setConfirm('reveal')}
              >
                <Sun aria-hidden="true" size={14} />
                {t`Reveal all`}
              </button>
            </div>
            <p className="text-sm text-text-muted">{t`Drag on the map to reveal or cover.`}</p>
            <p className="text-sm text-text-muted">{t`Fog is see-through for you; players see it opaque.`}</p>
            <p className="text-sm text-text-muted">{t`Press Esc to go back to Select.`}</p>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      {confirm && (
        <ConfirmDialog
          title={confirm === 'cover' ? t`Cover the whole map?` : t`Reveal the whole map?`}
          description={t`You can undo this with Ctrl+Z.`}
          confirmLabel={confirm === 'cover' ? t`Cover all` : t`Reveal all`}
          onConfirm={() => {
            onFill(confirm);
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
