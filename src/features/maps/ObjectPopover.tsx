import { useLingui } from '@lingui/react/macro';
import { Popover } from 'radix-ui';
import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import { dangerButton } from '../../components/styles';
import type { MapCanvasHandle } from './canvas/MapCanvas';
import type { WorldPoint } from './canvas/types';

/** Client position of a world point; follows the camera while mounted (one check per frame). */
function useScreenPoint(canvas: RefObject<MapCanvasHandle | null>, at: WorldPoint) {
  const [point, setPoint] = useState(() => canvas.current?.worldToScreen(at.x, at.y) ?? at);
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      const next = canvas.current?.worldToScreen(at.x, at.y);
      if (next) setPoint((p) => (p.x === next.x && p.y === next.y ? p : next));
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [canvas, at.x, at.y]);
  return point;
}

interface ObjectPopoverProps {
  canvas: RefObject<MapCanvasHandle | null>;
  /** World point the popover sits next to. */
  at: WorldPoint;
  title: string;
  icon: ReactNode;
  /** Save-and-close: called for Esc, clicks outside and the close request. */
  onClose: () => void;
  /** Shows a Delete button when given. */
  onDelete?: () => void;
  deleteLabel?: string;
  children: ReactNode;
}

/** A Radix popover anchored to an object on the map; its content edits a local draft. */
export function ObjectPopover({
  canvas,
  at,
  title,
  icon,
  onClose,
  onDelete,
  deleteLabel,
  children,
}: ObjectPopoverProps) {
  const { t } = useLingui();
  const point = useScreenPoint(canvas, at);
  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Anchor asChild>
        <span
          aria-hidden="true"
          className="pointer-events-none fixed size-0"
          style={{ left: point.x, top: point.y }}
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          aria-label={title}
          side="right"
          align="start"
          sideOffset={28}
          collisionPadding={12}
          updatePositionStrategy="always"
          className="z-30 flex max-h-[calc(100vh-2rem)] w-72 flex-col gap-3 overflow-y-auto rounded-md border border-gold/40 bg-surface-modal p-4 shadow-2xl"
        >
          <h3 className="flex items-center gap-2 font-display text-gold [&>svg]:size-4">
            {icon}
            {title}
          </h3>
          {children}
          {onDelete && (
            <div className="sticky bottom-0 -mx-4 -mb-4 bg-surface-modal p-4 pt-2">
              <button type="button" className={dangerButton} onClick={onDelete}>
                {deleteLabel ?? t`Delete`}
              </button>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
