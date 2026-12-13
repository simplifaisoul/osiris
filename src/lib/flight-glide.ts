/**
 * Smooth aircraft and ship movement between feed updates (dead reckoning).
 *
 * The flights route refreshes every ~90 s, so planes would sit still and then
 * jump. This moves each aircraft along its heading at its ground speed between
 * updates, the way God's Eye does, so planes glide across the map.
 *
 * It hooks MapLibre's GeoJSONSource.setData: when the map hands a flight
 * collection to a source, the collection is remembered and a once-a-second
 * timer pushes extrapolated positions. A fresh collection from the app simply
 * replaces the baseline. Ships move the same way, counted from the time of
 * their own last AIS report, so a refresh does not pull them backwards. Other
 * sources are never touched, and OsirisMap.tsx does not need to change.
 */
import * as maplibregl from 'maplibre-gl';

const TICK_MS = 1000;
const MAX_GLIDE_S = 180;        // stop extrapolating 3 min after the last real update
const MIN_SPEED_KT = 40;        // slower than this is parked or taxiing: leave it
const MAX_FEATURES = 15000;     // keep the per-second update cheap
const SHIP_MIN_KT = 0.5;        // below this a ship is anchored or moored
const SHIP_MAX_KT = 60;         // AIS sends 102.3 when the speed is unknown
const SHIP_MAX_GLIDE_S = 600;   // the maritime route drops reports older than this
const KT_TO_MS = 0.514444;
const EARTH_R = 6371008.8;
const DEG = Math.PI / 180;

interface Entry {
  source: any;
  features: any[];
  t0: number;
  lastDt: number;
  ships: boolean;
}

const tracked = new Map<string, Entry>();
let timer: ReturnType<typeof setInterval> | null = null;
let origSetData: ((this: any, ...a: any[]) => any) | null = null;

function isFlightCollection(d: any): boolean {
  if (!d || d.type !== 'FeatureCollection' || !Array.isArray(d.features) || d.features.length === 0) return false;
  if (d.features.length > MAX_FEATURES) return false;
  const p = d.features[0]?.properties;
  return !!p && 'icao24' in p && 'speed_knots' in p && 'heading' in p;
}

function isShipCollection(d: any): boolean {
  if (!d || d.type !== 'FeatureCollection' || !Array.isArray(d.features) || d.features.length === 0) return false;
  if (d.features.length > MAX_FEATURES) return false;
  const p = d.features[0]?.properties;
  return !!p && 'mmsi' in p && 'speed' in p && 'heading' in p && 'timestamp' in p;
}

function wrapLng(lng: number): number {
  return lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng;
}

/** The feature moved along `hdg` at `kt` for `dt` seconds. */
function move(f: any, kt: number, hdg: number, dt: number): any {
  const p = f.properties;
  const c = f.geometry.coordinates;
  const dist = kt * KT_TO_MS * dt;                     // metres travelled
  const brg = hdg * DEG;
  const lat = c[1];
  const cosLat = Math.max(0.05, Math.cos(lat * DEG));
  const nlat = Math.max(-85, Math.min(85, lat + (dist * Math.cos(brg)) / EARTH_R / DEG));
  const nlng = wrapLng(c[0] + (dist * Math.sin(brg)) / (EARTH_R * cosLat) / DEG);
  return { type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [nlng, nlat] } };
}

function advance(f: any, dt: number): any {
  const p = f.properties || {};
  const kt = p.speed_knots;
  const hdg = p.heading;
  if (!f.geometry?.coordinates || p.grounded || typeof kt !== 'number' || kt < MIN_SPEED_KT || typeof hdg !== 'number') return f;
  return move(f, kt, hdg, dt);
}

function advanceShip(f: any, now: number): any {
  const p = f.properties || {};
  const { speed: kt, heading: hdg, timestamp } = p;
  if (!f.geometry?.coordinates || typeof kt !== 'number' || kt < SHIP_MIN_KT || kt > SHIP_MAX_KT) return f;
  // AIS sends 511 when the heading is unknown.
  if (typeof hdg !== 'number' || hdg >= 360 || typeof timestamp !== 'number') return f;
  return move(f, kt, hdg, Math.max(0, Math.min(SHIP_MAX_GLIDE_S, (now - timestamp) / 1000)));
}

function shipsNow(features: any[]) {
  const now = Date.now();
  return { type: 'FeatureCollection', features: features.map(f => advanceShip(f, now)) };
}

function tick() {
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = performance.now();
  for (const [id, e] of tracked) {
    try {
      const map = e.source?.map;
      if (!map || map.getSource?.(id) !== e.source) { tracked.delete(id); continue; }
      if (e.ships) { origSetData!.call(e.source, shipsNow(e.features)); continue; }
      const dt = Math.min(MAX_GLIDE_S, (now - e.t0) / 1000);
      if (dt === e.lastDt) continue;                     // already at the cap
      e.lastDt = dt;
      origSetData!.call(e.source, { type: 'FeatureCollection', features: e.features.map(f => advance(f, dt)) });
    } catch {
      tracked.delete(id);
    }
  }
  if (tracked.size === 0 && timer) { clearInterval(timer); timer = null; }
}

function install() {
  const proto = (maplibregl as any).GeoJSONSource?.prototype;
  if (!proto || proto.__flightGlide || typeof proto.setData !== 'function') return;
  proto.__flightGlide = true;
  origSetData = proto.setData;

  proto.setData = function (this: any, data: any, ...rest: any[]) {
    try {
      const id = this?.id;
      if (id) {
        const ships = isShipCollection(data);
        if (ships || isFlightCollection(data)) {
          tracked.set(id, { source: this, features: data.features, t0: performance.now(), lastDt: 0, ships });
          if (!timer) timer = setInterval(tick, TICK_MS);
          if (ships) return origSetData!.call(this, shipsNow(data.features), ...rest);
        } else if (tracked.has(id) && data && data.type === 'FeatureCollection') {
          tracked.delete(id);                                // layer switched off or emptied
        }
      }
    } catch { /* never let tracking break the map */ }
    return origSetData!.call(this, data, ...rest);
  };
}

if (typeof window !== 'undefined') install();
