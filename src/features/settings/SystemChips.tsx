import { Trans } from '@lingui/react/macro';
import { Lock, Package } from 'lucide-react';
import type { SystemOrigin } from '../../bindings';

const chip =
  'inline-flex items-center gap-1 rounded-full border border-border-subtle px-2 py-px font-display text-[0.6875rem] tracking-[0.06em] [font-variant:small-caps]';

export function OriginChip({ origin }: { origin: SystemOrigin }) {
  return origin === 'builtIn' ? (
    <span className={`${chip} text-text-muted`}>
      <Lock aria-hidden="true" size={11} />
      <Trans>Built-in</Trans>
    </span>
  ) : (
    <span className={`${chip} text-link-npc`}>
      <Package aria-hidden="true" size={11} />
      <Trans>Imported</Trans>
    </span>
  );
}

/** Marks a system in the library, whether imported or duplicated. */
export function LibraryChip() {
  return (
    <span className={`${chip} text-link-npc`}>
      <Package aria-hidden="true" size={11} />
      <Trans>In your library</Trans>
    </span>
  );
}

export function InUseChip() {
  return (
    <span className={`${chip} text-sec-gear`}>
      <Trans>In use</Trans>
    </span>
  );
}

interface MetaProps {
  version: string;
  author: string;
  license: string;
}

/** Version, author and license on one line. */
export function SystemMeta({ version, author, license }: MetaProps) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-secondary">
      <span className="font-num text-xs">{version}</span>
      <span>
        <Trans>by {author}</Trans>
      </span>
      <span>{license}</span>
    </div>
  );
}
