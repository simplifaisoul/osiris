/**
 * OSIRIS camera wall: up to eight cameras open side by side.
 *
 * Clicking a camera on the map adds it to the wall. Once eight are open a
 * ninth is refused until one is closed, so a watch the reader started is never
 * closed for them. OI Assist, asked to look through cameras, makes room for
 * them by closing the ones open longest. Pure, so the page and the tests share
 * it.
 */
import { VEHICLES, type Label } from './vision/detect';
import type { Colour } from './vision/colour';
import type { Look } from './vision/store';

export const WALL_MAX = 8;

export interface WallCamera { id: string }

export interface Added<T> {
  wall: T[];
  /** Newly opened, in the order asked for. */
  added: T[];
  /** Already on the wall: left where they are. */
  open: T[];
  /** Not opened: the wall was full. */
  refused: T[];
}

/** The wall with `cameras` added at its end; `makeRoom` closes the longest-open others to fit them. */
export function addToWall<T extends WallCamera>(wall: readonly T[], cameras: readonly T[], makeRoom = false): Added<T> {
  const asked = cameras.filter((c, i) => cameras.findIndex(d => d.id === c.id) === i);
  const open = asked.filter(c => wall.some(w => w.id === c.id));
  const fresh = asked.filter(c => !wall.some(w => w.id === c.id));
  const next = [...wall];
  if (makeRoom) {
    const wanted = new Set(asked.map(c => c.id));
    while (next.length + fresh.length > WALL_MAX) {
      const i = next.findIndex(w => !wanted.has(w.id));
      if (i < 0) break;
      next.splice(i, 1);
    }
  }
  const room = Math.max(0, WALL_MAX - next.length);
  const added = fresh.slice(0, room);
  return { wall: [...next, ...added], added, open, refused: fresh.slice(room) };
}

/** How many columns `n` tiles sit in. */
export function wallColumns(n: number): number {
  return n <= 1 ? 1 : n <= 4 ? 2 : n <= 6 ? 3 : 4;
}

/**
 * How the wall is shown: a strip of small live tiles that keeps every camera
 * playing (and watching) out of the way, a panel beside the map, or the whole
 * screen.
 */
export type WallMode = 'min' | 'dock' | 'full';

/**
 * The fullscreen grid with one of `n` cameras in the spotlight. It takes the
 * left of the screen, spanning every row, and the others stack beside it: one
 * column of them, or two once there are more than four.
 */
export function spotlightGrid(n: number): { columns: string; rows: string } {
  const others = Math.max(1, n - 1);
  const side = others > 4 ? 2 : 1;
  return {
    columns: `minmax(0,3fr) repeat(${side},minmax(0,1fr))`,
    rows: `repeat(${Math.ceil(others / side)},minmax(0,1fr))`,
  };
}

/** What the cameras on the wall add up to. */
export interface WallTotals {
  /** Cameras analysed, of `cameras` on the wall; `working` are being read now. */
  analysed: number;
  cameras: number;
  working: number;
  /** In view on each camera's latest frame, summed. */
  vehicles: number;
  people: number;
  kinds: Partial<Record<Label, number>>;
  colours: Partial<Record<Colour, number>>;
  /** Live watches: everything counted passing so far, summed over the streams counting. */
  counted: { vehicles: number; people: number; moving: number; standing: number; streams: number } | null;
  /** The camera with the most vehicles in view, by its place on the wall (0-based). */
  busiest: { index: number; vehicles: number } | null;
}

export function wallTotals(looks: readonly (Look | null)[]): WallTotals {
  const t: WallTotals = { analysed: 0, cameras: looks.length, working: 0, vehicles: 0, people: 0, kinds: {}, colours: {}, counted: null, busiest: null };
  looks.forEach((look, index) => {
    if (look?.status === 'working') t.working++;
    const a = look?.analysis;
    if (!a) return;
    t.analysed++;
    let vehicles = 0;
    for (const [label, n] of Object.entries(a.counts) as [Label, number][]) {
      t.kinds[label] = (t.kinds[label] ?? 0) + n;
      if (VEHICLES.includes(label)) vehicles += n;
    }
    t.vehicles += vehicles;
    t.people += a.counts.person ?? 0;
    for (const [c, n] of Object.entries(a.colours ?? {}) as [Colour, number][]) t.colours[c] = (t.colours[c] ?? 0) + n;
    if (vehicles > 0 && (!t.busiest || vehicles > t.busiest.vehicles)) t.busiest = { index, vehicles };
    const tally = look.watch?.count?.tally;
    if (tally) {
      const c = t.counted ?? { vehicles: 0, people: 0, moving: 0, standing: 0, streams: 0 };
      t.counted = { vehicles: c.vehicles + tally.vehicles, people: c.people + tally.people, moving: c.moving + tally.moving, standing: c.standing + tally.standing, streams: c.streams + 1 };
    }
  });
  return t;
}
