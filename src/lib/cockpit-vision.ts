/**
 * OSIRIS — the vision cycle of the 3D and cockpit views
 *
 * NORMAL, night vision, thermal. The looks themselves are CockpitVision's;
 * this is the switch the flight HUD presses, and it goes back to NORMAL when
 * the view closes.
 */

export type Vision = 'none' | 'night_vision' | 'thermal';

let vision: Vision = 'none';
const listeners = new Set<() => void>();

export const getVision = (): Vision => vision;

export function subscribeVision(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setVision(next: Vision): void {
  if (next === vision) return;
  vision = next;
  listeners.forEach(l => l());
}

/** The look after this one: NORMAL → NVG → FLIR → NORMAL. */
export function nextVision(current: Vision): Vision {
  if (current === 'night_vision') return 'thermal';
  if (current === 'thermal') return 'none';
  return 'night_vision';
}

export function visionLabel(current: Vision): string {
  if (current === 'night_vision') return 'NVG';
  if (current === 'thermal') return 'FLIR';
  return 'NORMAL';
}
