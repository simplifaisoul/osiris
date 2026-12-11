/**
 * API feeds this browser added to the map, kept in this browser's
 * localStorage only; nothing leaves the device.
 *
 * Only the feed address and its display settings are stored. The map asks
 * each feed for fresh data when the page opens, so a saved source shows the
 * current answer rather than a stale copy. The list stops at the number of
 * calls the route allows a minute, so one load can restore all of it.
 */

import { API_SOURCE_LIMIT } from '@/lib/source-catalog';

export interface SavedApiSource {
  id: string;
  title: string;
  url: string;
  color: string;
  visible: boolean;
  opacity: number;
}

const KEY = 'osiris.api-sources.v1';

const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value);

/** What a stored list may hold: anything malformed is dropped rather than shown. */
export function parseSavedApiSources(raw: string | null): SavedApiSource[] {
  try {
    const value: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(value)) return [];
    const seen = new Set<string>();
    const out: SavedApiSource[] = [];
    for (const item of value) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const o = item as Record<string, unknown>;
      if (typeof o.id !== 'string' || !o.id.startsWith('api-') || seen.has(o.id)) continue;
      if (typeof o.title !== 'string' || !o.title.trim()) continue;
      if (typeof o.url !== 'string') continue;
      try {
        const url = new URL(o.url);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      } catch {
        continue;
      }
      seen.add(o.id);
      out.push({
        id: o.id,
        title: o.title.trim().slice(0, 120),
        url: o.url,
        color: isColor(o.color) ? o.color : '#D4AF37',
        visible: o.visible !== false,
        opacity: typeof o.opacity === 'number' && Number.isFinite(o.opacity)
          ? Math.min(1, Math.max(0, o.opacity))
          : 0.8,
      });
      if (out.length >= API_SOURCE_LIMIT) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function loadSavedApiSources(): SavedApiSource[] {
  try { return parseSavedApiSources(window.localStorage.getItem(KEY)); } catch { return []; }
}

export function saveApiSources(sources: SavedApiSource[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(sources.slice(0, API_SOURCE_LIMIT)));
  } catch { /* storage blocked or full: the map still works, the list just does not persist */ }
}
