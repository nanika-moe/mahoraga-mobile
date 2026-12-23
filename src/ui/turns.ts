import { useSyncExternalStore } from "react";

let turns = 0;
const listeners = new Set<() => void>();

export function turnWheel(notches = 1): void {
  turns += notches;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useTurns(): number {
  return useSyncExternalStore(subscribe, () => turns);
}
