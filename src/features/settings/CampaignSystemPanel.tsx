import { Trans, useLingui } from '@lingui/react/macro';
import { ArrowLeftRight, Check, FolderInput, Repeat, ShieldCheck, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { FieldRef } from '../../bindings';
import { ErrorAlert } from '../../components/ErrorAlert';
import { toast } from '../../components/toast-store';
import { ghostButton, goldButton, hint, panel } from '../../components/styles';
import { useCampaignSystem, useLibrary, useSwitchPreview, useSwitchSystem } from './api';
import { SystemMeta } from './SystemChips';

export function CampaignSystemPanel() {
  const { data: current } = useCampaignSystem();
  const [picking, setPicking] = useState(false);

  return (
    <section className={panel} aria-labelledby="campaign-system-title">
      <h2 id="campaign-system-title" className="text-lg">
        <Trans>Campaign system</Trans>
      </h2>
      {current && (
        <div className="flex flex-col gap-1">
          <span className="font-display text-lg text-gold-light">{current.name}</span>
          <SystemMeta version={current.version} author={current.author} license={current.license} />
          <span className={hint}>
            <Trans>{current.conditions.length} conditions</Trans>
          </span>
        </div>
      )}
      {picking ? (
        current && <SwitchFlow currentId={current.id} onDone={() => setPicking(false)} />
      ) : (
        <div>
          <button
            type="button"
            className={ghostButton}
            aria-expanded={false}
            onClick={() => setPicking(true)}
          >
            <Repeat aria-hidden="true" size={15} />
            <Trans>Switch system…</Trans>
          </button>
        </div>
      )}
    </section>
  );
}

function SwitchFlow({ currentId, onDone }: { currentId: string; onDone: () => void }) {
  const { t } = useLingui();
  const library = useLibrary();
  const [targetId, setTargetId] = useState<string | null>(null);
  const preview = useSwitchPreview(targetId);
  const switchSystem = useSwitchSystem();
  const options = library.data?.systems.filter((s) => s.id !== currentId) ?? [];
  const target = options.find((s) => s.id === targetId);

  function confirm() {
    if (!target) return;
    switchSystem.mutate(target.id, {
      onSuccess: () => {
        toast.info(t`Switched to ${target.name}`);
        onDone();
      },
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-md border border-gold/55 bg-surface-modal p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-display text-gold-light">
          <Trans>Switch to…</Trans>
        </legend>
        {options.map((s) => (
          <label key={s.id} className="flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="target-system"
              checked={targetId === s.id}
              onChange={() => setTargetId(s.id)}
            />
            <span>{s.name}</span>
            <span className="font-num text-xs text-text-muted">{s.version}</span>
          </label>
        ))}
      </fieldset>
      {target && preview.data && (
        <>
          <h3 className="flex items-center gap-2 font-display text-gold-light">
            <ArrowLeftRight aria-hidden="true" size={16} />
            <Trans>Switch to {target.name}</Trans>
          </h3>
          <div className="grid grid-cols-3 gap-3 max-[760px]:grid-cols-1">
            <Column title={t`Fields kept`} tone="text-sec-gear" icon={<Check size={14} />}>
              {preview.data.kept}
            </Column>
            <Column
              title={t`Moved to Other fields`}
              tone="text-act-move"
              icon={<FolderInput size={14} />}
            >
              {preview.data.moved}
            </Column>
            <Column
              title={t`Added, empty until filled`}
              tone="text-gold"
              icon={<Sparkles size={14} />}
            >
              {preview.data.added}
            </Column>
          </div>
          <p className="flex items-start gap-2 italic text-text-secondary">
            <ShieldCheck aria-hidden="true" size={16} className="mt-1 shrink-0 text-sec-gear" />
            <span>
              <Trans>
                Nothing is deleted: values for fields the new system doesn't have stay on each NPC
                under Other fields.
              </Trans>
            </span>
          </p>
        </>
      )}
      <ErrorAlert error={preview.error ?? switchSystem.error} />
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className={goldButton}
          disabled={!target || !preview.data || switchSystem.isPending}
          onClick={confirm}
        >
          <Repeat aria-hidden="true" size={15} />
          {target ? t`Switch to ${target.name}` : t`Switch`}
        </button>
        <button type="button" className={ghostButton} onClick={onDone}>
          <Trans>Cancel</Trans>
        </button>
      </div>
    </div>
  );
}

function Column({
  title,
  tone,
  icon,
  children,
}: {
  title: string;
  tone: string;
  icon: ReactNode;
  children: FieldRef[];
}) {
  return (
    <section className="rounded-sm border border-border-faint bg-surface-inset p-3">
      <h4
        className={`mb-2 flex items-center gap-2 font-display text-xs uppercase tracking-[0.12em] ${tone}`}
      >
        {icon}
        {title}
      </h4>
      <ul className="flex flex-col">
        {children.map((f) => (
          <li
            key={f.key}
            className="flex justify-between gap-2 border-t border-border-faint py-1 first:border-t-0"
          >
            <span>{f.label}</span>
            <span className="self-center font-num text-xs text-text-muted">{f.key}</span>
          </li>
        ))}
        {children.length === 0 && (
          <li className={hint}>
            <Trans>None</Trans>
          </li>
        )}
      </ul>
    </section>
  );
}
