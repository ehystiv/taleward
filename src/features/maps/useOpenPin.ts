import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { commands, type Pin_Serialize as Pin } from '../../bindings';
import { entityQuery } from '../entities/api';
import { useOpenEntity } from '../entities/useOpenEntity';

/** Opens what a pin points at: its map, or the sheet of its entity (a place opens its own map). */
export function useOpenPin(isWorldMap: boolean) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openEntity = useOpenEntity();
  const openMap = (mapId: string) => navigate({ to: '/campaign/map/$mapId', params: { mapId } });

  return async (pin: Pin) => {
    if (pin.targetMapId) return openMap(pin.targetMapId);
    if (!pin.targetEntityId) return;
    const entity = await queryClient.fetchQuery(entityQuery(pin.targetEntityId));
    if (entity.type === 'place' && isWorldMap) {
      const mapId = await commands.mapOfPlace(entity.id);
      if (mapId) return openMap(mapId);
    }
    openEntity(entity);
  };
}
