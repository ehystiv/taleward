import type { ReactNode } from 'react';
import type { EntityInput } from '../../bindings';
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
  /** Full name of an abbreviated header. */
  headerTitle?: string;
  align?: 'right' | 'center';
  /** `folderPath` is the entity's folder as "A › B", or null at the root. */
  render: (entity: EntitySummary, ctx: { folderPath: string | null }) => ReactNode;
}

export type RenderSheet = (entity: Entity) => ReactNode;

/** What a section's own sheet, cards and views can ask of the section page. */
export interface SectionApi {
  /** Shows the entity's sheet, whatever filter was hiding it. */
  open: (id: string) => void;
  edit: (id: string) => void;
  /** Opens the new-entity form; `onSave` replaces the plain create. */
  create: (onSave?: (input: EntityInput) => Promise<unknown>) => void;
}
