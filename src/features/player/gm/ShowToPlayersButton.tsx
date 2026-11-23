import { useLingui } from '@lingui/react/macro';
import { Eye, EyeOff } from 'lucide-react';
import { ghostButton } from '../../../components/styles';
import { useHideImageFromPlayers, usePlayerStatus, useShowImageToPlayers } from '../api';

/** Shows an image fullscreen to the players with its name, or takes the shown image away. */
export function ShowToPlayersButton({ assetId, title }: { assetId: string; title: string }) {
  const { t } = useLingui();
  const shown = usePlayerStatus().data?.imageShown ?? false;
  const show = useShowImageToPlayers();
  const hide = useHideImageFromPlayers();

  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      className={ghostButton}
      onClick={() => (shown ? hide.mutate(undefined) : show.mutate({ assetId, title }))}
    >
      <Icon aria-hidden="true" size={16} />
      {shown ? t`Hide from players` : t`Show to players`}
    </button>
  );
}
