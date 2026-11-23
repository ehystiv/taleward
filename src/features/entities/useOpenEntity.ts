import { useNavigate } from '@tanstack/react-router';
import type { EntityType } from '../../bindings';
import { sectionOfType } from '../../app/sections';

/** Returns a function that opens an entity's sheet in its section. */
export function useOpenEntity() {
  const navigate = useNavigate();
  return (entity: { id: string; type: EntityType }) => {
    const section = sectionOfType(entity.type);
    if (!section) return;
    void navigate({ to: section.to, search: { open: entity.id } });
  };
}
