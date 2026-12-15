'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { AddLayerObject, Map as MlMap, MapMouseEvent, SourceSpecification } from 'maplibre-gl';
import BasemapLook from '@/components/BasemapLook';
import { getLook, getServerLook, subscribeLook } from '@/lib/basemap/look-store';

/**
 * AEGIS MARTIN — the cyclone track, airspace and lightning layers.
 * Self-contained: it adds its own sources and layers to the map and removes them.
 * It also mounts the base map's light look (the white globe), since it already
 * has the map and is rendered once the map is ready.
 */

type Spec = {
  sources: Record<string, SourceSpecification>;
  layers: AddLayerObject[];
};

const EMPTY = { type: 'FeatureCollection' as const, features: [] };
const REFRESH_MS = 10 * 60_000;

/** Under the place names, or under the day/night shade on satellite. */
export function beneath(map: MlMap): string | undefined {
  const satellite = map.getLayer('satellite-layer') && map.getLayoutProperty('satellite-layer', 'visibility') !== 'none';
  const label = map.getStyle().layers.find(l => l.type === 'symbol' && /^places?$/.test(l['source-layer'] ?? ''))?.id;
  const before = satellite || !label ? 'day-night-fill' : label;
  return map.getLayer(before) ? before : undefined;
}

/** Adds a spec's sources and layers, again after a base-map change. Returns the way to remove them. */
export function mount(map: MlMap, spec: Spec): () => void {
  const ensure = () => {
    try {
      for (const [id, source] of Object.entries(spec.sources)) if (!map.getSource(id)) map.addSource(id, source);
      for (const layer of spec.layers) if (!map.getLayer(layer.id)) map.addLayer(layer, beneath(map));
    } catch { /* style not ready; style.load tries again */ }
  };
  ensure();
  map.on('style.load', ensure);
  return () => {
    map.off('style.load', ensure);
    try {
      for (const layer of spec.layers) if (map.getLayer(layer.id)) map.removeLayer(layer.id);
      for (const id of Object.keys(spec.sources)) if (map.getSource(id)) map.removeSource(id);
    } catch { /* map already gone */ }
  };
}

/** A popup of plain text lines, so feed text is never read as HTML. */
export function popupOn(map: MlMap, layer: string, lines: (p: Record<string, string>) => string[]): () => void {
  let popup: maplibregl.Popup | null = null;
  const onClick = (e: MapMouseEvent) => {
    if (!map.getLayer(layer)) return;
    const hit = map.queryRenderedFeatures(e.point, { layers: [layer] })[0];
    if (!hit) return;
    const box = document.createElement('div');
    // The map's popups have no background of their own.
    box.style.cssText = 'font:11px monospace;background:rgba(8,8,14,0.94);color:#e8eaed;border:1px solid rgba(255,255,255,0.14);border-radius:8px;padding:10px 30px 10px 12px';
    for (const text of lines(hit.properties as Record<string, string>).filter(Boolean)) {
      box.appendChild(document.createElement('div')).textContent = text;
    }
    popup?.remove();
    popup = new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
  };
  map.on('click', onClick);
  return () => { map.off('click', onClick); popup?.remove(); };
}

/** A GeoJSON layer fed by one of our routes; returns the status line to show. */
function useFeed(
  mapRef: React.RefObject<MlMap | null>, on: boolean, id: string, url: string, layers: AddLayerObject[],
  popupLayer: string, lines: (p: Record<string, string>) => string[], describe: (body: { features: unknown[]; storms?: number }) => string,
): string {
  const [status, setStatus] = useState('loading…');
  useEffect(() => {
    const map = mapRef.current;
    if (!on || !map) return;
    let data: GeoJSON.FeatureCollection = EMPTY;
    let stopped = false;
    const spec: Spec = { sources: { [id]: { type: 'geojson', data: EMPTY } }, layers };
    const unmount = mount(map, spec);
    const unpopup = popupOn(map, popupLayer, lines);
    const push = () => (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data);
    // A new style recreates the source empty: give it the data again.
    map.on('style.load', push);
    const load = async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (stopped) return;
        data = body;
        spec.sources[id] = { type: 'geojson', data };
        push();
        setStatus(describe(body));
      } catch {
        if (!stopped) setStatus('unavailable, retrying');
      }
    };
    setStatus('loading…');
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
      map.off('style.load', push);
      unpopup();
      unmount();
    };
    // Everything but the switch is fixed for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapRef, on]);
  return status;
}

const CYCLONE_LAYERS: AddLayerObject[] = [
  { id: 'am-cyclone-cone', type: 'fill', source: 'am-cyclones', filter: ['==', ['get', 'kind'], 'cone'], paint: { 'fill-color': '#00d4ff', 'fill-opacity': 0.14 } },
  { id: 'am-cyclone-track', type: 'line', source: 'am-cyclones', filter: ['==', ['get', 'kind'], 'track'], paint: { 'line-color': '#e8eaed', 'line-width': 2 } },
  {
    id: 'am-cyclone-position', type: 'circle', source: 'am-cyclones', filter: ['==', ['get', 'kind'], 'position'],
    paint: {
      'circle-radius': 5, 'circle-stroke-width': 1, 'circle-stroke-color': '#06060c',
      'circle-color': ['match', ['get', 'alert'], 'Red', '#ff4d4d', 'Orange', '#ffa53d', '#4dd98a'],
    },
  },
];

const AIRSPACE_LAYERS: AddLayerObject[] = [
  { id: 'am-airspace-fill', type: 'fill', source: 'am-airspace', paint: { 'fill-color': ['match', ['get', 'kind'], 'P', '#ff3b3b', '#ff9f1a'], 'fill-opacity': 0.18 } },
  { id: 'am-airspace-line', type: 'line', source: 'am-airspace', paint: { 'line-color': ['match', ['get', 'kind'], 'P', '#ff3b3b', '#ff9f1a'], 'line-width': 1 } },
];

function useLightning(mapRef: React.RefObject<MlMap | null>, on: boolean): void {
  useEffect(() => {
    const map = mapRef.current;
    if (!on || !map) return;
    // The stamp changes each refresh so the newest observation is fetched.
    const tiles = () => [`${window.location.origin}/api/hazards/lightning?bbox={bbox-epsg-3857}&t=${Math.floor(Date.now() / REFRESH_MS)}`];
    const spec: Spec = {
      sources: { 'am-lightning': { type: 'raster', tileSize: 256, maxzoom: 7, tiles: tiles(), attribution: 'Lightning: NOAA/NWS nowCOAST; derived from Vaisala NLDN/GLD360' } },
      layers: [{ id: 'am-lightning', type: 'raster', source: 'am-lightning', paint: { 'raster-opacity': 0.8 } }],
    };
    const unmount = mount(map, spec);
    const timer = setInterval(() => (map.getSource('am-lightning') as maplibregl.RasterTileSource | undefined)?.setTiles(tiles()), REFRESH_MS);
    return () => { clearInterval(timer); unmount(); };
  }, [mapRef, on]);
}

export default function HazardLayers({ mapRef, active, mapStyle }: {
  mapRef: React.RefObject<MlMap | null>;
  active: { cyclones?: boolean; lightning?: boolean; airspace?: boolean };
  /** The base map; the layers are placed again when it changes. */
  mapStyle?: string;
}) {
  const cyclones = !!active.cyclones, lightning = !!active.lightning, airspace = !!active.airspace;
  // The white globe: the page sets the look, this paints the base map to match.
  const look = useSyncExternalStore(subscribeLook, getLook, getServerLook);

  const stormStatus = useFeed(mapRef, cyclones, 'am-cyclones', '/api/hazards/cyclones', CYCLONE_LAYERS, 'am-cyclone-position',
    p => [p.name, `Alert: ${p.alert}`, p.severity, p.time && `Track time: ${p.time} UTC`, 'Source: GDACS'],
    b => (b.storms ? `${b.storms} active` : 'none active now'));
  const zoneStatus = useFeed(mapRef, airspace, 'am-airspace', '/api/hazards/airspace', AIRSPACE_LAYERS, 'am-airspace-fill',
    p => [p.name, p.kind === 'P' ? 'Prohibited airspace' : 'Restricted airspace', `${p.floor} to ${p.ceiling}`, p.times, 'FAA · not for flight planning'],
    b => `${b.features.length} zones · US only`);
  useLightning(mapRef, lightning);

  // Satellite or map underneath: put the layers back in their place, once the parent has switched.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const map = mapRef.current;
      if (!map) return;
      for (const id of ['am-lightning', 'am-airspace-fill', 'am-airspace-line', ...CYCLONE_LAYERS.map(l => l.id)]) {
        if (map.getLayer(id)) map.moveLayer(id, beneath(map));
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mapRef, mapStyle]);

  if (!cyclones && !lightning && !airspace) return <BasemapLook mapRef={mapRef} look={look} />;
  return (
    <>
      <BasemapLook mapRef={mapRef} look={look} />
      <div className="absolute z-[45] top-16 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none font-mono text-[10px] tracking-[0.16em] uppercase whitespace-nowrap text-white/70">
        {cyclones && <span className="rounded bg-black/60 px-2 py-0.5">Cyclones · {stormStatus}</span>}
        {airspace && <span className="rounded bg-black/60 px-2 py-0.5">Airspace · {zoneStatus}</span>}
        {lightning && <span className="rounded bg-black/60 px-2 py-0.5">Lightning · Americas and Pacific</span>}
      </div>
    </>
  );
}
