/**
 * AEGIS MARTIN — which look the base map is in (dark or the white globe).
 * The page sets it; BasemapLook, mounted beside the map's other layers,
 * reads it. A store rather than a prop so the map component stays as it is.
 */
import type { BasemapLook } from './light-mode';

let current: BasemapLook = 'dark';
const listeners = new Set<() => void>();

export const getLook = (): BasemapLook => current;
export const getServerLook = (): BasemapLook => 'dark';

export function setLook(look: BasemapLook): void {
  if (look === current) return;
  current = look;
  listeners.forEach(l => l());
}

export function subscribeLook(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
