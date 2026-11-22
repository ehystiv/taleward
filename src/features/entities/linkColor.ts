import type { EntityType } from '../../bindings';

const ALIAS: Partial<Record<EntityType, string>> = { spell: 'item' };

/** CSS variable holding the color of links that point to an entity of this type. */
export const linkColorVar = (type: EntityType): string => `var(--link-${ALIAS[type] ?? type})`;
