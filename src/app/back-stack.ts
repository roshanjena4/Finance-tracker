/**
 * Android back closes the top-most overlay first (sheet, then dialog), then navigates
 * (UI_DESIGN_GUIDELINES §19). Overlays register a handler while they are open.
 */
type BackHandler = () => void;

const stack: BackHandler[] = [];

export function pushBackHandler(handler: BackHandler): () => void {
  stack.push(handler);
  return () => {
    const index = stack.lastIndexOf(handler);
    if (index !== -1) stack.splice(index, 1);
  };
}

/** Runs the top-most overlay handler. Returns false when no overlay is open. */
export function handleBackInOverlay(): boolean {
  const handler = stack.at(-1);
  if (!handler) return false;
  handler();
  return true;
}

export function openOverlayCount(): number {
  return stack.length;
}
