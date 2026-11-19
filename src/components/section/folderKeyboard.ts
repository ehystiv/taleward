import type { KeyboardCoordinateGetter } from '@dnd-kit/core';

/** Arrow Up/Down jump to the next folder row or gap; the sortable getter only knows cards. */
export const folderKeyboardCoordinates: KeyboardCoordinateGetter = (
  event,
  { context: { active, collisionRect, droppableRects, droppableContainers } },
) => {
  if (!active || !collisionRect) return undefined;
  const sign = event.code === 'ArrowDown' ? 1 : event.code === 'ArrowUp' ? -1 : 0;
  if (sign === 0) return undefined;
  event.preventDefault();
  const next = droppableContainers
    .getEnabled()
    .filter((c) => String(c.id).startsWith('folder'))
    .flatMap((c) => {
      const rect = droppableRects.get(c.id);
      return rect && (rect.top - collisionRect.top) * sign > 0 ? [rect] : [];
    })
    .sort((a, b) => Math.abs(a.top - collisionRect.top) - Math.abs(b.top - collisionRect.top))[0];
  return next && { x: next.left, y: next.top };
};
