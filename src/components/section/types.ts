import type { ReactNode } from 'react';
import type { Entity, EntitySummary } from '../../features/entities/types';

/** What the section UI can do to an entity; every callback acts on the summary it was given. */
export interface EntityActions {
  open: (entity: EntitySummary) => void;
  edit: (entity: EntitySummary) => void;
  move: (entity: EntitySummary) => void;
  duplicate: (entity: EntitySummary) => void;
  remove: (entity: EntitySummary) => void;
  toggleFavorite: (entity: EntitySummary) => void;
}

export interface TableColumn {
  id: string;
  header: string;
  align?: 'right' | 'center';
  /** `folderPath` is the entity's folder as "A › B", or null at the root. */
  render: (entity: EntitySummary, ctx: { folderPath: string | null }) => ReactNode;
}

export type RenderSheet = (entity: Entity) => ReactNode;
