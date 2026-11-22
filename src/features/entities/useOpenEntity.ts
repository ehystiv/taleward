import { useNavigate } from '@tanstack/react-router';
import type { EntityType } from '../../bindings';
import { sectionOfType } from '../../app/sections';

// These types have no section screen yet (milestones 4 and 5), so there is nothing to open.
const WITHOUT_SCREEN: EntityType[] = ['quest', 'faction', 'journal'];

/** Whether entities of this type have a sheet that can be opened. */
export const hasScreen = (type: EntityType) => !WITHOUT_SCREEN.includes(type);

/** Returns a function that opens an entity's sheet in its section. */
export function useOpenEntity() {
  const navigate = useNavigate();
  return (entity: { id: string; type: EntityType }) => {
    const section = sectionOfType(entity.type);
    if (!section || !hasScreen(entity.type)) return;
    void navigate({ to: section.to, search: { open: entity.id } });
  };
}
