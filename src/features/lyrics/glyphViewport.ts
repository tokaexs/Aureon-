import { useSyncExternalStore } from 'react';

// The pages own the space between their controls. The visualizer owns its content.
let viewport: HTMLDivElement | null = null;
const listeners = new Set<() => void>();

export function setGlyphViewport(node: HTMLDivElement | null) {
  viewport = node;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGlyphViewport() {
  return useSyncExternalStore(subscribe, () => viewport);
}
