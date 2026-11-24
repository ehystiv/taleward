import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from '../../components/toast-store';
import { type Pin_Serialize as Pin } from '../../bindings';
import { entityQuery } from '../entities/api';
import { useErrorMessage } from '../campaign/errors';
import { useOpenEntity } from '../entities/useOpenEntity';
import { mapOfPlaceQuery } from './api';

/** Opens what a pin points at: its map, or the sheet of its entity (a place opens its own map). */
export function useOpenPin(isWorldMap: boolean) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const openEntity = useOpenEntity();
  const message = useErrorMessage();
  const openMap = (mapId: string) => navigate({ to: '/campaign/map/$mapId', params: { mapId } });

  async function open(pin: Pin) {
    if (pin.targetMapId) return openMap(pin.targetMapId);
    if (!pin.targetEntityId) return;
    const entity = await queryClient.fetchQuery(entityQuery(pin.targetEntityId));
    // A trashed target is as good as gone.
    if (entity.deletedAt) throw { kind: 'NotFound' };
    if (entity.type === 'place' && isWorldMap) {
      const mapId = await queryClient.fetchQuery(mapOfPlaceQuery(entity.id));
      if (mapId) return openMap(mapId);
    }
    openEntity(entity);
  }

  return (pin: Pin) => open(pin).catch((error: unknown) => toast.error(message(error)));
}
