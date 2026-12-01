import { Tooltip } from 'radix-ui';
import { useState } from 'react';
import type { GameSystem } from '../../bindings';
import { StatFieldSections, type StatEdits } from '../npcs/StatFieldSections';
import { groupFields, type Stats } from '../npcs/stats';

/** The NPC stat form with the defaults filled in; typing changes nothing outside this pane. */
export function PreviewForm(props: PreviewFormProps) {
  // Remount when a default or an error flag changes so a typed value never outlives it.
  return <PreviewFormBody key={JSON.stringify([props.stats, [...props.flagged]])} {...props} />;
}

interface PreviewFormProps {
  system: GameSystem;
  stats: Stats;
  flagged: ReadonlySet<string>;
}

function PreviewFormBody({ system, stats, flagged }: PreviewFormProps) {
  const [edits, setEdits] = useState<StatEdits>({});
  return (
    <Tooltip.Provider>
      <div className="flex flex-col gap-4">
        <StatFieldSections
          sections={groupFields(system, system.fields)}
          stats={stats}
          edits={edits}
          onEdit={(key, value) => setEdits({ ...edits, [key]: value })}
          flagged={flagged}
        />
      </div>
    </Tooltip.Provider>
  );
}
