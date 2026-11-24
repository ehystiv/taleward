import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import type { ReactNode } from 'react';
import type { EntitySummary } from '../../features/entities/types';
import { EntityCard } from './EntityCard';
import { GridList } from './GridList';
import type { EntityActions } from './types';

interface CardGridProps {
  entities: EntitySummary[];
  color: string;
  renderMeta: (entity: EntitySummary) => ReactNode;
  renderAction?: (entity: EntitySummary) => ReactNode;
  actions: EntityActions;
  reorderable: boolean;
}

export function CardGrid({
  entities,
  color,
  renderMeta,
  renderAction,
  actions,
  reorderable,
}: CardGridProps) {
  return (
    <SortableContext items={entities.map((e) => e.id)} strategy={rectSortingStrategy}>
      <GridList
        items={entities}
        getKey={(e) => e.id}
        renderItem={(entity) => (
          <EntityCard
            entity={entity}
            color={color}
            meta={renderMeta(entity)}
            extraAction={renderAction?.(entity)}
            actions={actions}
            reorderable={reorderable}
          />
        )}
      />
    </SortableContext>
  );
}
