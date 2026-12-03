/**
 * Computes viewport-safe fixed coordinates and open direction for floating dropdown menus.
 * Prevents clipping inside overflow-hidden/overflow-auto modals and ensures upward flip
 * only when space below is insufficient AND space above is actually larger.
 */
export function computeDropdownPosition(triggerRect, viewport, options = {}) {
  const {
    preferredMaxHeight = 250,
    minHeightBeforeFlip = 200,
    headerReservePx = 46,
    minMenuWidth = 0,
    margin = 8,
    gap = 4,
  } = options;

  const vw = viewport?.width ?? 1280;
  const vh = viewport?.height ?? 800;

  const spaceBelow = Math.max(0, vh - triggerRect.bottom - margin - gap);
  const spaceAbove = Math.max(0, triggerRect.top - margin - gap);

  // Open downward whenever there is enough room OR downward room >= upward room
  const openUpward = spaceBelow < minHeightBeforeFlip && spaceAbove > spaceBelow;
  const availableSpace = openUpward ? spaceAbove : spaceBelow;

  const totalMenuMaxHeight = Math.max(110, Math.min(preferredMaxHeight, availableSpace));
  const listMaxHeight = Math.max(72, totalMenuMaxHeight - headerReservePx);

  const desiredWidth = Math.max(triggerRect.width || 180, Number(minMenuWidth) || 0);
  const clampedWidth = Math.min(desiredWidth, Math.max(140, vw - margin * 2));
  const maxLeft = Math.max(margin, vw - clampedWidth - margin);
  const left = Math.min(Math.max(margin, triggerRect.left), maxLeft);

  if (openUpward) {
    return {
      openUpward: true,
      left: Math.round(left),
      bottom: Math.round(Math.max(margin, vh - triggerRect.top + gap)),
      top: null,
      width: Math.round(clampedWidth),
      listMaxHeight: Math.round(listMaxHeight),
      totalMenuMaxHeight: Math.round(totalMenuMaxHeight),
    };
  }

  return {
    openUpward: false,
    left: Math.round(left),
    top: Math.round(Math.max(margin, triggerRect.bottom + gap)),
    bottom: null,
    width: Math.round(clampedWidth),
    listMaxHeight: Math.round(listMaxHeight),
    totalMenuMaxHeight: Math.round(totalMenuMaxHeight),
  };
}
