/**
 * AEGIS MARTIN — the cockpit's vision cycle
 *
 * NORMAL, night vision, thermal. The looks themselves are VisionLooks'; this
 * is the switch the cockpit HUD presses. It overrides the Data Layers toggles
 * while a view is open (null leaves them in charge) and is handed back when
 * the view closes. The cycle follows God's Eye View's vision button.
 */

export type VisionOverride = 'none' | 'night_vision' | 'thermal' | null;

let vision: VisionOverride = null;
const listeners = new Set<() => void>();

export const getVision = (): VisionOverride => vision;

export function subscribeVision(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setVision(next: VisionOverride): void {
  if (next === vision) return;
  vision = next;
  listeners.forEach(l => l());
}

/** The look after this one: NORMAL → NVG → FLIR → NORMAL. Handing back control counts as NORMAL. */
export function nextVision(current: VisionOverride): Exclude<VisionOverride, null> {
  if (current === 'night_vision') return 'thermal';
  if (current === 'thermal') return 'none';
  return 'night_vision';
}

export function visionLabel(current: VisionOverride): string {
  if (current === 'night_vision') return 'NVG';
  if (current === 'thermal') return 'FLIR';
  return 'NORMAL';
}
