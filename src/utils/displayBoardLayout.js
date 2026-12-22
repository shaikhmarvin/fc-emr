export function getDisplayBoardLayout(viewportWidth, viewportHeight, roomCount, contentHeight) {
  const aspectRatio = viewportWidth / viewportHeight;
  const columns = Math.max(1, Math.min(roomCount, 8,
    Math.round(Math.sqrt(roomCount * aspectRatio / 1.2))
  ));
  const width = Math.max(680, columns * 282 + 24);
  const scale = Math.min(viewportWidth / width, viewportHeight / Math.max(1, contentHeight));
  return {
    columns,
    width,
    scale,
    left: Math.max(0, (viewportWidth - width * scale) / 2),
  };
}
