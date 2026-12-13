import { useLingui } from '@lingui/react/macro';
import { useParams } from '@tanstack/react-router';
import { MonitorPlay } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import type { PlayerStatus_Serialize as PlayerStatus } from '../../../bindings';
import { useMaps } from '../../maps/api';
import {
  useBlankPlayers,
  useClosePlayerWindow,
  useFitForPlayers,
  useHideImageFromPlayers,
  useOpenPlayerWindow,
  usePlayerStatus,
  useSendViewToPlayers,
  useShowMapToPlayers,
} from '../api';
import { useVisibleRectStore } from './visibleRect';

const item =
  'cursor-default rounded-sm px-3 py-1.5 outline-none data-[highlighted]:bg-active-bg data-[disabled]:opacity-40';

/** What the players see, in a few words, for the button's second line. */
function useStateLabel(status: PlayerStatus | undefined) {
  const { t } = useLingui();
  const maps = useMaps().data;
  if (!status?.open) return t`Closed`;
  if (status.blank) return t`Blank`;
  if (status.imageShown) return t`Showing an image`;
  const name = maps?.find((m) => m.id === status.mapId)?.name;
  return name ? t`Showing: ${name}` : t`Open`;
}

/** The header's Player Window button and its menu (second screen for the table). */
export function PlayerWindowButton() {
  const { t } = useLingui();
  const status = usePlayerStatus().data;
  const label = useStateLabel(status);
  // The map screen below the header, when one is open.
  const { mapId } = useParams({ strict: false });
  const readVisibleRect = useVisibleRectStore((s) => s.read);
  const open = useOpenPlayerWindow();
  const close = useClosePlayerWindow();
  const showMap = useShowMapToPlayers();
  const sendView = useSendViewToPlayers();
  const fit = useFitForPlayers();
  const hideImage = useHideImageFromPlayers();
  const blank = useBlankPlayers();

  const isOpen = status?.open ?? false;
  const shownHere = !!mapId && status?.mapId === mapId;

  function send() {
    const rect = readVisibleRect?.();
    if (rect) sendView.mutate(rect);
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="flex items-center gap-2 rounded-sm border border-border-subtle px-3 py-1 text-left hover:border-gold"
        aria-label={t`Player Window: ${label}`}
        title={t`Player Window: ${label}`}
      >
        <MonitorPlay aria-hidden="true" size={16} className="text-gold" />
        <span className="flex flex-col leading-tight whitespace-nowrap max-[1180px]:sr-only">
          <b className="font-display text-xs tracking-[0.06em] font-normal">{t`Player Window`}</b>
          <span className="flex items-center gap-1.5 text-xs text-text-muted">
            {isOpen && <span aria-hidden="true" className="size-1.5 rounded-full bg-sec-gear" />}
            <span className="max-w-48 truncate" title={label}>
              {label}
            </span>
          </span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          className="z-30 flex min-w-56 flex-col rounded-sm border border-gold/40 bg-surface-modal p-1 shadow-2xl"
        >
          <DropdownMenu.Item
            className={item}
            onSelect={() => (isOpen ? close.mutate(undefined) : open.mutate(undefined))}
          >
            {isOpen ? t`Close Player Window` : t`Open Player Window`}
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="my-1 h-px bg-border-faint" />
          <DropdownMenu.Item
            className={item}
            disabled={!mapId}
            onSelect={() => mapId && showMap.mutate(mapId)}
          >
            {t`Show this map to players`}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={item}
            disabled={!shownHere || !readVisibleRect}
            onSelect={send}
          >
            {t`Send my view`}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={item}
            disabled={!status?.mapId}
            onSelect={() => fit.mutate(undefined)}
          >
            {t`Fit the map for players`}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={item}
            disabled={!status?.imageShown}
            onSelect={() => hideImage.mutate(undefined)}
          >
            {t`Hide the shown image`}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={item}
            disabled={!isOpen}
            onSelect={() => blank.mutate(!status?.blank)}
          >
            {status?.blank ? t`Unblank the screen` : t`Blank the screen`}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
