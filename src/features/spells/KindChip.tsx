import { Brain, Sparkles, Swords, Zap } from 'lucide-react';
import { useLingui } from '@lingui/react/macro';
import type { SpellKind } from '../../bindings';
import { Chip } from '../../components/section/SheetParts';
import { useKindLabels } from './useKindLabels';

const icons = { weapon: Swords, spell: Sparkles, ability: Zap };

export function KindChip({ kind }: { kind: SpellKind }) {
  const labels = useKindLabels();
  const Icon = icons[kind];
  return (
    <Chip>
      <Icon aria-hidden="true" size={13} style={{ color: 'var(--sec-spells)' }} />
      {labels[kind]}
    </Chip>
  );
}

export function ConcentrationBadge() {
  const { t } = useLingui();
  return (
    <Chip>
      <Brain aria-hidden="true" size={13} className="text-gold" />
      {t`Concentration`}
    </Chip>
  );
}
