import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { AlertCircle, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { Tabs } from 'radix-ui';
import { useId, useState } from 'react';
import { hasValue, type Stats } from '../npcs/stats';
import { previewSystem } from './draftSystem';
import { PreviewForm } from './PreviewForm';
import { PreviewSheet } from './PreviewSheet';
import type { DraftField, DraftGroup } from './validation';

interface SystemPreviewProps {
  fields: DraftField[];
  groups: DraftGroup[];
  /** Uids of the fields with a validation problem in the editor. */
  invalid: ReadonlySet<string>;
  /** Values the core computed for formula fields, by uid. */
  computed: Stats;
  /** The core is still computing, so the computed values may be stale. */
  checking: boolean;
}

const tab =
  'rounded-sm px-3 py-1 font-display text-sm text-text-muted data-[state=active]:bg-active-bg data-[state=active]:text-gold-light';
const body = 'max-h-[360px] overflow-auto p-3 @[1100px]:max-h-[calc(100vh-14rem)]';

/** A live NPC built from the unsaved draft; wide editors show it as a side column, narrow ones behind a disclosure. */
export function SystemPreview({ fields, groups, invalid, computed, checking }: SystemPreviewProps) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const paneId = useId();
  const titleId = useId();
  const system = previewSystem(fields, groups, invalid);
  const stats: Stats = {};
  for (const { key, default: value } of system.fields) {
    if (value != null && hasValue(value)) stats[key] = value;
  }
  Object.assign(stats, computed);
  const empty = (
    <div className="flex items-start gap-2 text-sm text-text-muted">
      <EyeOff aria-hidden="true" size={15} className="mt-0.5 shrink-0" />
      <p className="grid gap-1">
        <strong className="font-semibold text-text">{t`Add a field to see the preview.`}</strong>
        <span>{t`Fields you add appear here as you type.`}</span>
      </p>
    </div>
  );

  return (
    <>
      <div className="sticky top-0 z-10 order-1 flex items-center gap-3 rounded-md border border-border-subtle bg-surface-modal px-3 py-2 @[1100px]:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={paneId}
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-2 rounded-sm px-2 py-1 font-display text-sm tracking-[0.06em] text-gold-light hover:bg-active-bg"
        >
          <ChevronRight aria-hidden="true" size={16} className={open ? 'rotate-90' : ''} />
          <Eye aria-hidden="true" size={16} />
          {open ? t`Hide preview` : t`Show preview`}
        </button>
        <span className="ml-auto text-xs text-text-muted">
          <Trans>Live from your unsaved draft</Trans>
        </span>
      </div>
      <section
        id={paneId}
        aria-labelledby={titleId}
        aria-busy={checking}
        className={`${open ? '' : 'hidden'} order-2 min-w-0 rounded-md border border-border-subtle bg-surface @[1100px]:order-none @[1100px]:sticky @[1100px]:top-4 @[1100px]:col-start-2 @[1100px]:row-start-1 @[1100px]:block @[1100px]:self-start`}
      >
        <Tabs.Root defaultValue="sheet">
          <div className="flex items-center gap-3 border-b border-border-faint px-3 py-2">
            <h3 id={titleId} className="flex items-center gap-2 font-display text-sm">
              <Eye aria-hidden="true" size={15} className="text-gold" />
              {t`Preview`}
            </h3>
            <Tabs.List aria-label={t`Preview mode`} className="ml-auto flex gap-1">
              <Tabs.Trigger value="sheet" className={tab}>
                {t`Sheet`}
              </Tabs.Trigger>
              <Tabs.Trigger value="form" className={tab}>
                {t`Form`}
              </Tabs.Trigger>
            </Tabs.List>
          </div>
          <Tabs.Content value="sheet" tabIndex={0} className={body}>
            {fields.length === 0 ? (
              empty
            ) : (
              <PreviewSheet system={system} stats={stats} flagged={invalid} />
            )}
          </Tabs.Content>
          <Tabs.Content value="form" tabIndex={0} className={body}>
            {fields.length === 0 ? (
              empty
            ) : (
              <PreviewForm system={system} stats={stats} flagged={invalid} />
            )}
          </Tabs.Content>
        </Tabs.Root>
        <p
          role="status"
          className="flex items-center gap-2 border-t border-border-faint px-3 py-2 text-xs text-text-muted"
        >
          {invalid.size > 0 ? (
            <>
              <AlertCircle aria-hidden="true" size={13} className="text-danger" />
              {plural(invalid.size, {
                one: '# field with an error in the editor',
                other: '# fields with an error in the editor',
              })}
            </>
          ) : (
            t`Draft preview with default values. Nothing here is saved.`
          )}
        </p>
      </section>
    </>
  );
}
