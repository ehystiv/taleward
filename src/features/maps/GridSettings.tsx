import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Crosshair, EyeOff, Grid3x3, Hexagon, Square } from 'lucide-react';
import { Popover } from 'radix-ui';
import type { Grid } from '../../bindings';
import { ghostButton, textInput } from '../../components/styles';
import { NumberField } from '../../components/NumberField';
import { gridSpec } from './canvas/grid';
import { Field, Segmented } from './controls';
import type { GridEditor } from './useGridEditor';
import { ToolButton } from './ToolButton';

const colors = [
  { hex: '#e7ce92', name: msg`Gold` },
  { hex: '#e8dcc4', name: msg`Parchment` },
  { hex: '#060602', name: msg`Ink` },
  { hex: '#3fa7a3', name: msg`Teal` },
  { hex: '#e34640', name: msg`Red` },
];

const DEFAULT_OPACITY = 0.4;

type ShapeChoice = Grid['shape'] | 'hidden';

/** The grid tool: a toolbar button whose popover edits the grid live and saves on close. */
export function GridSettings({ editor }: { editor: GridEditor }) {
  const { t, i18n } = useLingui();
  const { draft } = editor;
  const spec = draft && gridSpec(draft);

  const choice: ShapeChoice = draft && !draft.visible ? 'hidden' : (draft?.shape ?? 'square');
  const pick = (value: ShapeChoice) =>
    editor.change(value === 'hidden' ? { visible: false } : { shape: value, visible: true });

  return (
    <Popover.Root
      open={draft !== null}
      onOpenChange={(open) => (open ? editor.open() : editor.close())}
    >
      <Popover.Trigger asChild>
        <ToolButton
          label={t`Grid settings`}
          icon={<Grid3x3 aria-hidden="true" size={18} />}
          pressed={draft !== null}
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label={t`Grid settings`}
          side="right"
          align="start"
          sideOffset={12}
          collisionPadding={12}
          // Calibration clicks land on the map, which would otherwise dismiss the popover.
          onInteractOutside={(e) => editor.calibrating && e.preventDefault()}
          className="z-30 flex w-72 flex-col gap-3 rounded-md border border-gold/40 bg-surface-modal p-4 shadow-2xl"
        >
          {draft && spec && editor.calibrating ? (
            <>
              <p>{t`Click two opposite corners of one cell on the map.`}</p>
              <button type="button" className={ghostButton} onClick={editor.stopCalibration}>
                {t`Cancel`}
              </button>
            </>
          ) : (
            draft &&
            spec && (
              <>
                <h3 className="flex items-center gap-2 font-display text-gold">
                  <Grid3x3 aria-hidden="true" size={16} />
                  {t`Grid`}
                </h3>
                <Segmented
                  label={t`Grid shape`}
                  value={choice}
                  options={[
                    {
                      value: 'square',
                      label: (
                        <>
                          <Square aria-hidden="true" size={14} />
                          {t`Square`}
                        </>
                      ),
                    },
                    {
                      value: 'hex',
                      label: (
                        <>
                          <Hexagon aria-hidden="true" size={14} />
                          {t`Hex`}
                        </>
                      ),
                    },
                    {
                      value: 'hidden',
                      label: (
                        <>
                          <EyeOff aria-hidden="true" size={14} />
                          {t`Hidden`}
                        </>
                      ),
                    },
                  ]}
                  onChange={pick}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Field id="grid-size" title={t`Cell size (px)`}>
                    <NumberField
                      id="grid-size"
                      min={1}
                      className={textInput}
                      value={spec.size}
                      accept={(n) => n > 0}
                      onChange={(size) => editor.change({ size })}
                    />
                  </Field>
                  <Field id="grid-opacity" title={t`Opacity`}>
                    <input
                      id="grid-opacity"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((draft.opacity ?? DEFAULT_OPACITY) * 100)}
                      onChange={(e) => editor.change({ opacity: Number(e.target.value) / 100 })}
                    />
                  </Field>
                  <Field id="grid-offset-x" title={t`Offset X`}>
                    <NumberField
                      id="grid-offset-x"
                      className={textInput}
                      value={spec.ox}
                      onChange={(offsetX) => editor.change({ offsetX })}
                    />
                  </Field>
                  <Field id="grid-offset-y" title={t`Offset Y`}>
                    <NumberField
                      id="grid-offset-y"
                      className={textInput}
                      value={spec.oy}
                      onChange={(offsetY) => editor.change({ offsetY })}
                    />
                  </Field>
                </div>
                <div role="radiogroup" aria-label={t`Grid color`} className="flex gap-2">
                  {colors.map(({ hex, name }) => (
                    <button
                      key={hex}
                      type="button"
                      role="radio"
                      aria-checked={draft.color === hex}
                      aria-label={i18n._(name)}
                      style={{ background: hex }}
                      title={i18n._(name)}
                      className="size-7 rounded-full border-2 border-border-subtle focus-visible:ring-2 focus-visible:ring-gold focus-visible:outline-none aria-checked:border-text"
                      onClick={() => editor.change({ color: hex })}
                    />
                  ))}
                </div>
                <button type="button" className={ghostButton} onClick={editor.startCalibration}>
                  <Crosshair aria-hidden="true" size={14} />
                  {t`Calibrate with two clicks`}
                </button>
                <p className="text-sm text-text-muted">{t`Changes show at once and are saved when you close this panel (Esc or click outside).`}</p>
              </>
            )
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
